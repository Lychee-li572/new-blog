import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mount, flushPromises } from "@vue/test-utils"
import { createMemoryHistory, createRouter } from "vue-router"
import AdminLogin from "@/views/AdminLogin.vue"

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div />" } },
      { path: "/admin", component: { template: "<div />" } },
    ],
  })
}

beforeEach(() => {
  vi.stubEnv("VITE_BLOG_DATA_SOURCE", "api")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("AdminLogin 接口模式", () => {
  it("凭据错误时显示具体错误信息", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ error: "invalid_credentials" }, 401)))
    const router = makeRouter()
    await router.push("/admin")
    await router.isReady()
    const wrapper = mount(AdminLogin, { global: { plugins: [router] } })

    await wrapper.get('input[type="email"]').setValue("a@example.test")
    await wrapper.get('input[type="password"]').setValue("wrong")
    await wrapper.get("form").trigger("submit")
    await flushPromises()

    expect(wrapper.text()).toContain("邮箱或密码不正确")
    expect(router.currentRoute.value.path).toBe("/admin")
  })

  it("登录成功后跳转到管理后台", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ user: { id: "u1", email: "a@example.test" } })))
    const router = makeRouter()
    await router.push("/admin")
    await router.isReady()
    const wrapper = mount(AdminLogin, { global: { plugins: [router] } })

    await wrapper.get('input[type="email"]').setValue("a@example.test")
    await wrapper.get('input[type="password"]').setValue("secret")
    await wrapper.get("form").trigger("submit")
    await flushPromises()

    expect(router.currentRoute.value.path).toBe("/admin")
    expect(wrapper.text()).not.toContain("邮箱或密码不正确")
  })

  it("展示会话服务不可用提示", async () => {
    const router = makeRouter()
    await router.push("/admin")
    await router.isReady()
    const wrapper = mount(AdminLogin, {
      props: { notice: "服务暂时不可用，请稍后重试" },
      global: { plugins: [router] },
    })

    expect(wrapper.text()).toContain("服务暂时不可用，请稍后重试")
  })
})
