const select = selector => document.querySelector(selector)
const form = select("form")
const password = select("#password")
const notice = select("#notice")

let pending
async function content(path, signal) {
  const response = await fetch("/api/admin/" + path, { signal, cache: "no-store" })
  if (response.status === 401) render(null)
  if (!response.ok) throw new Error()
  return response.json()
}

async function loadPosts(signal) {
  const counts = select("#counts")
  counts.textContent = "正在读取文章…"
  try {
    const [list, { categories }, { tags }] = await Promise.all(
      ["posts?limit=100", "categories", "tags"].map(path => content(path, signal)))
    if (signal.aborted) return
    counts.textContent = `${list.total} 篇文章 · ${categories.length} 个分类 · ${tags.length} 个标签`
    for (const post of list.posts) {
      const row = document.createElement("details")
      const heading = document.createElement("summary")
      heading.textContent = (post.featured ? "推荐" : post.published ? "已发布" : "草稿") + "　" + post.title
      const info = document.createElement("p")
      info.textContent = [post.created_at.slice(0, 10), post.category || "未分类", ...post.tags].join(" · ")
      const body = document.createElement("pre")
      row.append(heading, info, body)
      row.addEventListener("toggle", async () => {
        if (!row.open || row.dataset.loaded) return
        body.textContent = "正在读取正文…"
        try {
          const result = await content("posts?id=" + encodeURIComponent(post.id), signal)
          body.textContent = result.post.content
          row.dataset.loaded = "true"
        } catch { body.textContent = "暂时无法读取，请收起后重试。" }
      })
      select("#posts").append(row)
    }
  } catch {
    if (!signal.aborted) counts.textContent = "暂时无法读取，请刷新后重试。"
  }
}

function render(user) {
  pending?.abort()
  select("#posts").replaceChildren()
  select("#counts").textContent = ""
  if (user) {
    pending = new AbortController()
    loadPosts(pending.signal)
  }
  select("#title").textContent = user ? "文章预览" : "管理员登录"
  form.hidden = Boolean(user)
  select("section").hidden = !user
  select("#account").textContent = user?.email || ""
}

async function request(action, payload) {
  notice.textContent = ""
  document.querySelectorAll("button").forEach(button => { button.disabled = true })
  try {
    const response = await fetch("/api/auth/" + action, payload ? {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Blog-Admin": "1" },
      body: JSON.stringify(payload),
    } : { cache: "no-store" })
    if (response.status === 204) return render(null)
    const result = await response.json()
    if (response.ok && result.user) return render(result.user)
    if (result.error === "unauthorized") return render(null)
    if (result.error === "invalid_credentials") notice.textContent = "邮箱或密码不正确。"
    else if (result.error === "rate_limited") notice.textContent = "登录尝试过多，请在 10 分钟后重试。"
    else throw new Error()
  } catch {
    if (action === "session") render(null)
    notice.textContent = "暂时无法确认登录状态，请刷新后重试。"
  } finally {
    document.querySelectorAll("button").forEach(button => { button.disabled = false })
    password.value = ""
  }
}

form.addEventListener("submit", event => {
  event.preventDefault()
  request("login", { email: select("#email").value, password: password.value })
})
select("#logout").addEventListener("click", () => request("logout", {}))
request("session")
