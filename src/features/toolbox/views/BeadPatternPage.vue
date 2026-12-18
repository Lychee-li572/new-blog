<template>
  <section class="mx-auto max-w-[1660px] px-2 sm:px-4">
    <router-link
      to="/toolbox"
      class="flex h-11 w-fit items-center px-2 text-sm no-underline hover:underline"
      style="color: var(--accent-primary)"
    >
      ← 返回工具箱
    </router-link>

    <iframe
      src="/toolbox-assets/bead-pattern.html"
      title="拼豆图纸生成器"
      class="block h-[calc(100dvh-124px)] w-full rounded-xl border md:min-h-[746px]"
      style="border-color: var(--border)"
    />
  </section>
</template>
