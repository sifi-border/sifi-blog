<script lang="ts">
/** 告知ポストへの反応を、認証不要の公開 API からブラウザで取得して表示する。 */
import Button from "@components/atoms/action/Button.svelte";
import Avatar from "@components/atoms/display/Avatar.svelte";
import { onMount } from "svelte";

let { url }: { url: string } = $props();

const API = "https://public.api.bsky.app/xrpc/app.bsky.feed";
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

type Label = { val: string };
type Author = {
	did: string;
	handle: string;
	displayName?: string;
	avatar?: string;
	labels?: Label[];
};
type Post = {
	uri: string;
	author: Author;
	record: { text: string; createdAt: string };
	embed?: unknown;
	likeCount?: number;
	repostCount?: number;
	replyCount?: number;
	quoteCount?: number;
	labels?: Label[];
};
// 削除・ブロック済みの返信には post がない
type Thread = { post?: Post; replies?: Thread[] };
type Reply = { post: Post; replies: Reply[] };

let root = $state<Post>();
let replies = $state<Reply[]>([]);
let likers = $state<Author[]>([]);
let failed = $state(false);

const isHidden = (labels: Label[] = []) =>
	labels.some((l) => HIDDEN_LABELS.has(l.val));
const nameOf = (a: Author) => a.displayName || a.handle;
const profileUrl = (a: Author) => `https://bsky.app/profile/${a.did}`;
const postUrl = (p: Post) =>
	`${profileUrl(p.author)}/post/${p.uri.split("/").pop()}`;
const formatDate = (iso: string) =>
	new Date(iso).toLocaleString("ja-JP", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: "Asia/Tokyo",
	});

/** 作者が非表示にした返信と、ラベル付きの投稿・アカウントを除く */
function visibleReplies(nodes: Thread[] = [], hidden: string[] = []): Reply[] {
	return nodes
		.flatMap(({ post, replies }) =>
			!post ||
			hidden.includes(post.uri) ||
			isHidden(post.labels) ||
			isHidden(post.author.labels)
				? []
				: [{ post, replies: visibleReplies(replies, hidden) }],
		)
		.sort((a, b) =>
			a.post.record.createdAt.localeCompare(b.post.record.createdAt),
		);
}

async function get(method: string, params: Record<string, string>) {
	const res = await fetch(`${API}.${method}?${new URLSearchParams(params)}`);
	if (!res.ok) throw new Error(`${method}: ${res.status}`);
	return res.json();
}

onMount(async () => {
	try {
		// URL の形式は content.config.ts で検証済み
		const [, , , , actor, , rkey] = url.split("/");
		const { thread, threadgate } = await get("getPostThread", {
			uri: `at://${actor}/app.bsky.feed.post/${rkey}`,
			depth: "5",
			parentHeight: "0",
		});
		if (!thread.post) throw new Error("post not found");
		replies = visibleReplies(thread.replies, threadgate?.record?.hiddenReplies);
		root = thread.post;
	} catch {
		failed = true;
		return;
	}
	// いいねした人の一覧は、取得に失敗しても本体の表示に影響させない
	const { likes } = await get("getLikes", {
		uri: root?.uri ?? "",
		limit: "24",
	}).catch(() => ({ likes: [] }));
	likers = likes
		.map((l: { actor: Author }) => l.actor)
		.filter((a: Author) => !isHidden(a.labels));
});
</script>

{#snippet replyList(items: Reply[])}
	<ul>
		{#each items as { post, replies } (post.uri)}
			<li>
				<div class="row">
					<a href={profileUrl(post.author)} target="_blank" rel="noopener noreferrer nofollow" class="row">
						<Avatar src={post.author.avatar} fallback={nameOf(post.author)[0]} size={32} />
						<strong>{nameOf(post.author)}</strong>
					</a>
					<a href={postUrl(post)} target="_blank" rel="noopener noreferrer nofollow" class="muted">
						{formatDate(post.record.createdAt)}
					</a>
					<span class="muted">♡ {post.likeCount ?? 0}</span>
				</div>
				<p class="text">{post.record.text}</p>
				{#if post.embed}
					<a href={postUrl(post)} target="_blank" rel="noopener noreferrer nofollow" class="muted">添付を Bluesky で見る ↗</a>
				{/if}
				{#if replies.length}{@render replyList(replies)}{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="bsky">
	<div class="row">
		{#if root}
			<span>♡ {root.likeCount ?? 0} いいね</span>
			<span>⟲ {(root.repostCount ?? 0) + (root.quoteCount ?? 0)} リポスト</span>
			<span>↩ {root.replyCount ?? 0} リプライ</span>
		{:else}
			<span class="muted">{failed ? "Bluesky の反応を読み込めませんでした。" : "Bluesky から読み込み中…"}</span>
		{/if}
		<Button href={url} target="_blank" rel="noopener noreferrer" label="Bluesky で反応する ↗" class="ml-auto" />
	</div>

	{#if likers.length}
		<div class="row">
			{#each likers as a (a.did)}
				<a href={profileUrl(a)} target="_blank" rel="noopener noreferrer nofollow" title={nameOf(a)} aria-label={nameOf(a)}>
					<Avatar src={a.avatar} fallback={nameOf(a)[0]} size={32} />
				</a>
			{/each}
		</div>
	{/if}

	{#if replies.length}{@render replyList(replies)}{/if}
</div>

<style>
	.bsky,
	ul {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
	}
	.muted {
		color: var(--on-surface-variant);
		font-size: 0.8rem;
	}
	.text {
		margin: 0.4rem 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	li > ul {
		margin-top: 0.75rem;
		padding-left: 1rem;
		border-left: 2px solid var(--outline-variant);
	}
</style>
