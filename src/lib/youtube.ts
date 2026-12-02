export function getYouTubeVideo(input: string | null | undefined) {
  if (!input?.trim()) return null;

  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;

  let id: string | null = null;
  switch (url.hostname) {
    case "youtu.be":
      id = /^\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
      break;
    case "youtube.com":
    case "www.youtube.com":
    case "m.youtube.com":
      id = url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
      break;
    case "www.youtube-nocookie.com":
      id = /^\/embed\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
      break;
  }

  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  return {
    id,
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  };
}
