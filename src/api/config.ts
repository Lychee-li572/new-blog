export function isApiMode(): boolean {
  return import.meta.env.VITE_BLOG_DATA_SOURCE === "api"
}
