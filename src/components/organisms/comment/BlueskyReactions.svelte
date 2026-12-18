<script lang="ts">
/**
 * Bluesky のポストへの反応（いいね・リポスト・リプライ）を記事下に表示する。
 * - 認証不要の公開 AppView API (public.api.bsky.app) をクライアントから直接叩く
 * - 作者が非表示にしたリプライ（threadgate.hiddenReplies）や
 *   !hide 等のラベル付き投稿は表示しない
 * - 本文はプレーンテキストとして描画し、facets（リンク・メンション・タグ）だけリンク化
 */
import { onMount } from "svelte";

let { url, lang = "ja" }: { url: string; lang?: string } = $props();

const API = "https://public.api.bsky.app/xrpc";
const MAX_DEPTH = 4;
const LIKERS_LIMIT = 24;
const HIDDEN_LABELS = new Set([
	"!hide",
	"!warn",
	"porn",
	"sexual",
	"nudity",
	"graphic-media",
	"gore",
	"spam",
]);

type Author = {
	did: string;
	handle: string;
	displayName?: string;
	avatar?: string;
	labels?: { val: string }[];
};
type Facet = {
	index: { byteStart: number; byteEnd: number };
	features: { $type: string; uri?: string; did?: string; tag?: string }[];
};
type PostView = {
	uri: string;
	author: Author;
	record: { text?: string; createdAt?: string; facets?: Facet[] };
	embed?: { $type?: string };
	likeCount?: number;
	repostCount?: number;
	replyCount?: number;
	quoteCount?: number;
	labels?: { val: string }[];
};
type ThreadNode = {
	$type?: string;
	post?: PostView;
	replies?: ThreadNode[];
};
type Reply = { post: PostView; replies: Reply[] };
type Segment = { text: string; href?: string };

let root: PostView | null = $state(null);
let replies: Reply[] = $state([]);
let likers: Author[] = $state([]);
let status: "loading" | "ready" | "error" = $state("loading");

const postUrl = $derived(toWebUrl(url));

function toAtUri(input: string): string | null {
	const s = input.trim();
	if (s.startsWith("at://")) return s;
	const m = s.match(/bsky\.app\/profile\/([^/]+)\/post\/([^/?#]+)/);
	return m ? `at://${m[1]}/app.bsky.feed.post/${m[2]}` : null;
}

function toWebUrl(input: string): string {
	const m = input.match(/^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/?#]+)/);
	return m ? `https://bsky.app/profile/${m[1]}/post/${m[2]}` : input;
}

function postWebUrl(p: PostView): string {
	const rkey = p.uri.split("/").pop();
	return `https://bsky.app/profile/${p.author.handle}/post/${rkey}`;
}

function isHidden(p: PostView, hidden: Set<string>): boolean {
	if (hidden.has(p.uri)) return true;
	const labels = [...(p.labels ?? []), ...(p.author.labels ?? [])];
	return labels.some((l) => HIDDEN_LABELS.has(l.val));
}

function collect(nodes: ThreadNode[] | undefined, hidden: Set<string>, depth: number): Reply[] {
	if (!nodes || depth > MAX_DEPTH) return [];
	return nodes
		.filter((n) => n.$type === "app.bsky.feed.defs#threadViewPost" && n.post)
		.filter((n) => !isHidden(n.post as PostView, hidden))
		.map((n) => ({
			post: n.post as PostView,
			replies: collect(n.replies, hidden, depth + 1),
		}))
		.sort(
			(a, b) =>
				Date.parse(a.post.record.createdAt ?? "") -
				Date.parse(b.post.record.createdAt ?? ""),
		);
}

/** facets は UTF-8 のバイトオフセットなので、バイト列で切り出す */
function segments(text: string, facets: Facet[] | undefined): Segment[] {
	if (!facets?.length) return [{ text }];
	const enc = new TextEncoder();
	const dec = new TextDecoder();
	const bytes = enc.encode(text);
	const out: Segment[] = [];
	let cursor = 0;
	const sorted = [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart);
	for (const f of sorted) {
		const { byteStart, byteEnd } = f.index;
		if (byteStart < cursor || byteEnd > bytes.length) continue;
		if (byteStart > cursor) out.push({ text: dec.decode(bytes.slice(cursor, byteStart)) });
		const feat = f.features[0];
		let href: string | undefined;
		if (feat?.$type === "app.bsky.richtext.facet#link" && feat.uri && /^https?:\/\//.test(feat.uri)) href = feat.uri;
		else if (feat?.$type === "app.bsky.richtext.facet#mention" && feat.did) href = `https://bsky.app/profile/${feat.did}`;
		else if (feat?.$type === "app.bsky.richtext.facet#tag" && feat.tag) href = `https://bsky.app/hashtag/${encodeURIComponent(feat.tag)}`;
		out.push({ text: dec.decode(bytes.slice(byteStart, byteEnd)), href });
		cursor = byteEnd;
	}
	if (cursor < bytes.length) out.push({ text: dec.decode(bytes.slice(cursor)) });
	return out;
}

const dateFmt = new Intl.DateTimeFormat(lang === "ja" ? "ja-JP" : "en-US", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Tokyo",
});
function formatDate(iso?: string): string {
	const t = Date.parse(iso ?? "");
	return Number.isNaN(t) ? "" : dateFmt.format(t);
}

async function getJson(path: string, params: Record<string, string>) {
	const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, {
		headers: { Accept: "application/json" },
	});
	if (!res.ok) throw new Error(`${path}: ${res.status}`);
	return res.json();
}

onMount(async () => {
	const uri = toAtUri(url);
	if (!uri) {
		status = "error";
		return;
	}
	try {
		const data = await getJson("app.bsky.feed.getPostThread", {
			uri,
			depth: String(MAX_DEPTH + 1),
			parentHeight: "0",
		});
		const thread = data.thread as ThreadNode;
		if (thread.$type !== "app.bsky.feed.defs#threadViewPost" || !thread.post) {
			throw new Error("post not found");
		}
		const hidden = new Set<string>(data.threadgate?.record?.hiddenReplies ?? []);
		root = thread.post;
		replies = collect(thread.replies, hidden, 1);
		status = "ready";
		// いいねした人一覧は DID ベースの URI で取得（失敗しても本体は表示する）
		if ((thread.post.likeCount ?? 0) > 0) {
			getJson("app.bsky.feed.getLikes", { uri: thread.post.uri, limit: String(LIKERS_LIMIT) })
				.then((d) => {
					likers = (d.likes ?? [])
						.map((l: { actor: Author }) => l.actor)
						.filter((a: Author) => !(a.labels ?? []).some((l) => HIDDEN_LABELS.has(l.val)));
				})
				.catch(() => {});
		}
	} catch {
		status = "error";
	}
});
</script>

{#snippet avatar(a: Author, size: string)}
	{#if a.avatar}
		<img src={a.avatar} alt="" loading="lazy" decoding="async" class="bsky-avatar {size}" />
	{:else}
		<span class="bsky-avatar {size} bsky-avatar--empty" aria-hidden="true">
			{(a.displayName || a.handle).slice(0, 1).toUpperCase()}
		</span>
	{/if}
{/snippet}

{#snippet replyList(items: Reply[], depth: number)}
	<ul class="bsky-replies" class:bsky-replies--nested={depth > 1}>
		{#each items as r (r.post.uri)}
			<li class="bsky-reply">
				<div class="bsky-reply__head">
					<a href={`https://bsky.app/profile/${r.post.author.did}`} target="_blank" rel="noopener noreferrer nofollow" class="bsky-reply__author">
						{@render avatar(r.post.author, "bsky-avatar--md")}
						<span class="bsky-reply__name">{r.post.author.displayName || r.post.author.handle}</span>
						<span class="bsky-reply__handle">@{r.post.author.handle}</span>
					</a>
					<a href={postWebUrl(r.post)} target="_blank" rel="noopener noreferrer nofollow" class="bsky-reply__date">
						{formatDate(r.post.record.createdAt)}
					</a>
				</div>
				<p class="bsky-reply__text">
					{#each segments(r.post.record.text ?? "", r.post.record.facets) as seg}
						{#if seg.href}<a href={seg.href} target="_blank" rel="noopener noreferrer nofollow ugc">{seg.text}</a>{:else}{seg.text}{/if}
					{/each}
				</p>
				{#if r.post.embed}
					<a href={postWebUrl(r.post)} target="_blank" rel="noopener noreferrer nofollow" class="bsky-reply__embed">
						{lang === "ja" ? "添付を Bluesky で見る" : "View attachment on Bluesky"} ↗
					</a>
				{/if}
				<div class="bsky-reply__meta">
					<span title="likes">♡ {r.post.likeCount ?? 0}</span>
					{#if (r.post.repostCount ?? 0) > 0}<span title="reposts">⟲ {r.post.repostCount}</span>{/if}
				</div>
				{#if r.replies.length}
					{@render replyList(r.replies, depth + 1)}
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="bsky" aria-live="polite">
	{#if status === "loading"}
		<p class="bsky-muted">{lang === "ja" ? "Bluesky から読み込み中…" : "Loading from Bluesky…"}</p>
	{:else if status === "error" || !root}
		<p class="bsky-muted">
			{lang === "ja" ? "Bluesky のスレッドを読み込めませんでした。" : "Couldn't load the Bluesky thread."}
			<a href={postUrl} target="_blank" rel="noopener noreferrer">{lang === "ja" ? "Bluesky で開く" : "Open on Bluesky"} ↗</a>
		</p>
	{:else}
		<div class="bsky-stats">
			<a href={postUrl} target="_blank" rel="noopener noreferrer" class="bsky-stat" title="likes">
				<span class="bsky-stat__icon">♡</span><span class="bsky-stat__num">{root.likeCount ?? 0}</span>
				<span class="bsky-stat__label">{lang === "ja" ? "いいね" : "likes"}</span>
			</a>
			<a href={postUrl} target="_blank" rel="noopener noreferrer" class="bsky-stat" title="reposts">
				<span class="bsky-stat__icon">⟲</span><span class="bsky-stat__num">{(root.repostCount ?? 0) + (root.quoteCount ?? 0)}</span>
				<span class="bsky-stat__label">{lang === "ja" ? "リポスト" : "reposts"}</span>
			</a>
			<a href={postUrl} target="_blank" rel="noopener noreferrer" class="bsky-stat" title="replies">
				<span class="bsky-stat__icon">💬</span><span class="bsky-stat__num">{root.replyCount ?? 0}</span>
				<span class="bsky-stat__label">{lang === "ja" ? "リプライ" : "replies"}</span>
			</a>
			<a href={postUrl} target="_blank" rel="noopener noreferrer" class="bsky-cta">
				{lang === "ja" ? "Bluesky で反応する" : "Reply on Bluesky"} ↗
			</a>
		</div>

		{#if likers.length}
			<div class="bsky-likers" aria-label={lang === "ja" ? "いいねした人" : "Liked by"}>
				{#each likers as a (a.did)}
					<a href={`https://bsky.app/profile/${a.did}`} target="_blank" rel="noopener noreferrer nofollow" title={a.displayName || a.handle}>
						{@render avatar(a, "bsky-avatar--sm")}
					</a>
				{/each}
				{#if (root.likeCount ?? 0) > likers.length}
					<span class="bsky-muted bsky-likers__more">+{(root.likeCount ?? 0) - likers.length}</span>
				{/if}
			</div>
		{/if}

		{#if replies.length}
			{@render replyList(replies, 1)}
		{:else}
			<p class="bsky-muted">
				{lang === "ja"
					? "まだコメントはありません。Bluesky のポストにリプライするとここに表示されます。"
					: "No comments yet. Reply to the Bluesky post and it will show up here."}
			</p>
		{/if}
	{/if}
</div>

<style>
	.bsky { display: flex; flex-direction: column; gap: 1rem; color: var(--on-surface); }
	.bsky-muted { color: var(--on-surface-variant); font-size: 0.9rem; margin: 0; }
	.bsky-muted a, .bsky-reply__text a { color: var(--primary); text-decoration: underline; text-underline-offset: 2px; }

	.bsky-stats { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
	.bsky-stat {
		display: inline-flex; align-items: baseline; gap: 0.35rem;
		padding: 0.4rem 0.85rem; border-radius: var(--shape-corner-full, 999px);
		background: var(--surface-container-high); color: var(--on-surface);
		text-decoration: none; transition: background 0.2s;
	}
	.bsky-stat:hover { background: var(--surface-container-highest); }
	.bsky-stat__icon { color: var(--primary); }
	.bsky-stat__num { font-weight: 700; font-variant-numeric: tabular-nums; }
	.bsky-stat__label { font-size: 0.8rem; color: var(--on-surface-variant); }
	.bsky-cta {
		margin-left: auto; padding: 0.45rem 1rem; border-radius: var(--shape-corner-full, 999px);
		background: var(--primary); color: var(--on-primary, #fff); font-weight: 600; font-size: 0.9rem;
		text-decoration: none;
	}
	.bsky-cta:hover { filter: brightness(1.08); }

	.bsky-likers { display: flex; flex-wrap: wrap; align-items: center; }
	.bsky-likers a { margin-right: -0.4rem; }
	.bsky-likers__more { margin-left: 0.8rem; }

	.bsky-avatar {
		display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
		border-radius: 50%; object-fit: cover; background: var(--surface-container-highest);
		border: 2px solid var(--card-bg); font-weight: 700; color: var(--on-surface-variant);
	}
	.bsky-avatar--sm { width: 2rem; height: 2rem; font-size: 0.8rem; }
	.bsky-avatar--md { width: 2.25rem; height: 2.25rem; font-size: 0.9rem; border: none; }

	.bsky-replies { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1rem; }
	.bsky-replies--nested { margin-top: 0.85rem; padding-left: 1rem; border-left: 2px solid var(--outline-variant); }
	.bsky-reply__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem 0.75rem; }
	.bsky-reply__author { display: inline-flex; align-items: center; gap: 0.5rem; min-width: 0; text-decoration: none; color: inherit; }
	.bsky-reply__name { font-weight: 700; }
	.bsky-reply__handle, .bsky-reply__date { color: var(--on-surface-variant); font-size: 0.8rem; text-decoration: none; }
	.bsky-reply__handle { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.bsky-reply__date:hover { text-decoration: underline; }
	.bsky-reply__text { margin: 0.4rem 0 0 2.75rem; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; }
	.bsky-reply__embed { display: inline-block; margin: 0.35rem 0 0 2.75rem; font-size: 0.8rem; color: var(--primary); }
	.bsky-reply__meta { display: flex; gap: 0.9rem; margin: 0.3rem 0 0 2.75rem; font-size: 0.8rem; color: var(--on-surface-variant); }

	@media (max-width: 640px) {
		.bsky-cta { margin-left: 0; width: 100%; text-align: center; }
		.bsky-reply__text, .bsky-reply__embed, .bsky-reply__meta { margin-left: 0; }
	}
</style>
