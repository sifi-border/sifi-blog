import type { ProfileConfig } from "@/types/config";
import { withUserConfig } from "../utils/config-overlay.ts";

/**
 * 博主资料：头像 / 名称 / 简介 / 社交链接（侧栏 Profile 卡片、页脚、RSS 作者等消费）。
 * 类型见 src/types/config.ts。
 */
export const profileConfig: ProfileConfig = withUserConfig("profile", {
	avatar: "assets/images/my-avatar.png", // Relative to the /src directory. Relative to the /public directory if it starts with '/'
	name: "sifi-border",
	bio: "Nothing human life.",
	links: [
		{
			name: "Spotify",
			icon: "fa7-brands:spotify",
			url: "https://open.spotify.com/user/rsm2bt6ee4h74xiwz6qwikm58",
		},
		{
			name: "Bluesky",
			icon: "fa7-brands:bluesky",
			url: "https://bsky.app/profile/sifi-border.net",
		},
		{
			name: "GitHub",
			icon: "fa7-brands:github",
			url: "https://github.com/sifi-border/",
		},
	],
});
