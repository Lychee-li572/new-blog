export function backendEnabled() {
  const env = process.env.VERCEL_ENV
  return (env === "preview" || env === "production") &&
    Boolean(process.env.BLOG_DB_KEY) && process.env.BLOG_DB_KEY !== "disabled"
}
