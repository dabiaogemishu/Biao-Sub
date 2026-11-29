<template>
  <dialog class="modal" :class="{ 'modal-open': store.remoteModal.show }">
    <div class="modal-box glass-panel max-w-2xl">
      <h3 class="font-bold text-xl text-adaptive-white mb-6 flex items-center gap-2">
        <i class="fa-solid fa-globe text-success"></i> 导入远程订阅
      </h3>

      <p class="text-xs text-adaptive-muted mb-4">粘贴机场给你的订阅地址，面板会在线拉取节点并保存到资源池。</p>

      <!-- 订阅链接 -->
      <div class="form-control mb-4">
        <label class="label"><span class="label-text text-adaptive-muted">订阅链接</span></label>
        <input v-model="store.remoteModal.url" type="text" placeholder="粘贴 https:// 开头的订阅地址"
          class="input input-bordered bg-adaptive-input w-full" />
      </div>

      <!-- 名称（可选） -->
      <div class="form-control mb-4">
        <label class="label"><span class="label-text text-adaptive-muted">名称（可选）</span></label>
        <input v-model="store.remoteModal.name" type="text" placeholder="留空则按订阅内容自动命名"
          class="input input-bordered bg-adaptive-input w-full" />
      </div>

      <!-- UA 选择（新增） -->
      <div class="form-control mb-6">
        <label class="label">
          <span class="label-text text-adaptive-muted">告诉机场你是哪类客户端（User-Agent）</span>
          <div class="tooltip tooltip-left" data-tip="如果导入失败或节点不全，试试换一个选项">
            <i class="fa-regular fa-circle-question text-adaptive-muted opacity-60"></i>
          </div>
        </label>
        <select v-model="store.remoteModal.ua" class="select select-bordered bg-adaptive-input w-full">
          <option value="clash-verge/v1.7.7">Clash Verge（默认，适合拉取 Clash 配置）</option>
          <option value="v2rayNG/1.8.5">v2rayNG（适合拉取普通节点列表）</option>
          <option value="ClashMeta/1.0">Clash Meta（部分机场的 Meta 格式）</option>
        </select>
        <label class="label">
           <span class="label-text-alt text-adaptive-muted text-opacity-50">
             有的机场会按客户端类型返回不同内容。如果提示无法解析或节点变少，通常改成 v2rayNG 就能解决。
           </span>
        </label>
        <input v-model="customUa" type="text" placeholder="一般不用填。只有机场要求特定标识时，再在这里填写自定义 User-Agent"
          class="input input-bordered input-sm bg-adaptive-input w-full mt-2" />
      </div>

      <p v-if="store.remoteModal.error" class="text-error text-sm mb-2">{{ store.remoteModal.error }}</p>

      <div class="modal-action">
        <button class="btn btn-ghost" @click="store.remoteModal.show = false">取消</button>
        <button class="btn btn-success" @click="submitRemote" :disabled="store.remoteModal.loading">
          <span v-if="store.remoteModal.loading" class="loading loading-spinner loading-sm"></span>
          {{ store.remoteModal.loading ? '获取中...' : '导入' }}
        </button>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop" @click="store.remoteModal.show = false"></form>
  </dialog>
</template>

<script setup>
import { ref } from 'vue'
import { useMainStore } from '../../stores/main.js'
import { authFetch, loadResources } from '../../api/index.js'
import { revealResources, showToast } from '../../utils/helpers.js'
import { failureText, mergeSavedResources } from '../../utils/panel.js'
import { API } from '../../api/config.js'

const store = useMainStore()
const customUa = ref('')

function showRemoteError(message) {
    store.remoteModal.error = message
    showToast(message, 'error')
}

async function submitRemote() {
    if (!String(store.remoteModal.url || '').trim()) {
        showRemoteError('请输入订阅链接')
        return
    }

    store.remoteModal.loading = true
    store.remoteModal.error = ''
    try {
      const res = await authFetch(`${API}/remote`, {
        method: 'POST',
        body: { 
          url: store.remoteModal.url, 
          name: store.remoteModal.name,
          ua: customUa.value.trim() || store.remoteModal.ua
        }
      })
      if (res && res.success) {
        showToast(`导入成功：${res.data.nodeCount}个节点，已在资源池中标出`)
        store.remoteModal.show = false
        store.remoteModal.url = ''
        store.remoteModal.name = ''
        store.remoteModal.error = ''
        customUa.value = ''
        if (Array.isArray(res.resources) && res.resources.length) {
          store.resources = mergeSavedResources(store.resources, res.resources)
        }
        await loadResources()
        if (Array.isArray(res.resources) && res.resources.length) {
          store.resources = mergeSavedResources(store.resources, res.resources)
        }
        revealResources(res.resources || (res.data ? [res.data] : []))
      } else {
        showRemoteError(failureText(res, res && res.status, '导入失败'))
      }
    } catch (e) {
        showRemoteError(e.message || '导入失败')
    }
    store.remoteModal.loading = false
}
</script>
