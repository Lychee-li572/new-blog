export function backendEnabled() {
  if (process.env.BLOG_DB_MODE === "local") return true
  const env = process.env.VERCEL_ENV
  return (env === "preview" || env === "production") &&
    Boolean(process.env.BLOG_DB_KEY) && process.env.BLOG_DB_KEY !== "disabled"
}
