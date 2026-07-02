<template>
  <EditorShell
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    @image-uploading="$emit('imageUploading', $event)"
    @image-error="$emit('imageError', $event)"
  />
</template>

<script setup lang="ts">
import EditorShell from "./MilkdownEditorShell.vue"

defineProps<{
  modelValue: string
  placeholder?: string
}>()

defineEmits<{
  "update:modelValue": [value: string]
  imageUploading: [uploading: boolean]
  imageError: [message: string]
}>()
</script>
