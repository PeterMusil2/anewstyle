import data from "@anew/content/advice.json";
import { getYouTubeVideo } from "./youtube";

type AdviceArticle = (typeof data.articles)[number] & { videoYoutubeUrl?: string };

export const articles: AdviceArticle[] = data.articles;
export const advicePath = "/poradna/";
export const articlePath = (slug: string) => `/${slug}/`;
export const isAdvicePath = (path: string) =>
  path === advicePath || articles.some(({ slug }) => path === articlePath(slug));

export function getMountingVideo(article: Pick<AdviceArticle, "slug" | "videoYoutubeUrl">) {
  if (article.slug !== "montaz-sviticiho-kamenneho-panelu") return null;

  return {
    thumbnail: "/images/poradna/montaz-video-frame.webp",
    source: "/videos/montaz-panelu.mp4",
    youtube: getYouTubeVideo(article.videoYoutubeUrl),
  };
}
