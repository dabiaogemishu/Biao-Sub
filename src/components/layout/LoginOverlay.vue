<template>
  <div class="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 backdrop-blur-md px-4">
    <div class="card w-full max-w-sm glass-panel shadow-2xl overflow-hidden">
      <div class="card-body text-center p-8">
        <div class="mb-5 flex justify-center">
          <span class="brand-mark text-xl"><i class="fa-solid fa-bolt"></i></span>
        </div>
        <h2 class="card-title justify-center text-2xl text-adaptive-white mb-1">BiaoSUB</h2>
        <p class="text-adaptive-muted text-sm mb-6">先把节点或机场订阅放进资源池，再做成聚合组，把订阅链接复制到客户端</p>
        <label class="sr-only" for="admin-password">管理密码</label>
        <input id="admin-password" type="password" v-model="store.loginPassword" placeholder="请输入管理密码"
          aria-label="管理密码"
          class="input input-bordered w-full bg-adaptive-input text-center text-lg tracking-widest"
          @keyup.enter="handleLogin" />
        <label class="label cursor-pointer justify-start gap-2 mt-4 px-0">
          <input v-model="rememberLogin" type="checkbox" class="checkbox checkbox-sm checkbox-primary" />
          <span class="label-text text-sm text-adaptive-muted">在这个浏览器记住登录（12 小时内不用再输入）</span>
        </label>
        <button class="btn btn-primary w-full mt-3" @click="handleLogin" :disabled="store.loginLoading">
          <span v-if="store.loginLoading" class="loading loading-spinner loading-sm"></span>
          {{ store.loginLoading ? '验证中...' : '登录' }}
        </button>
        <p v-if="passwordError" class="text-error text-sm mt-3">{{ passwordError }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useMainStore } from '../../stores/main.js'
import { writeSession, rememberPreferred, loadResources, loadGroups, loadTemplates } from '../../api/index.js'
import { clearPanelState, listsLoadedSuccessfully } from '../../utils/session.js'
import { showToast } from '../../utils/helpers.js'
import { API } from '../../api/config.js'

const store = useMainStore()
const passwordError = ref('')
const rememberLogin = ref(rememberPreferred())

async function handleLogin() {
  if (!String(store.loginPassword || '').trim()) {
    passwordError.value = '请输入密码'
    showToast('请输入密码', 'error')
    return
  }
  passwordError.value = ''
  store.loginLoading = true
  try {
    const res = await fetch(`${API}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: store.loginPassword })
    })
    const data = await res.json()
    if (data.success && data.token) {
      writeSession(data.token, rememberLogin.value)
      store.loginPassword = ''
      store.resourcesReady = false
      const loaded = await Promise.all([loadResources(), loadGroups(), loadTemplates()])
      if (listsLoadedSuccessfully(loaded)) {
        store.isLoggedIn = true
        showToast('登录成功')
      } else {
        writeSession('')
        store.isLoggedIn = false
        clearPanelState(store)
        passwordError.value = '登录成功，但加载数据失败，请重试'
        showToast('登录成功，但加载数据失败，请重试', 'error')
      }
    } else {
      passwordError.value = data.error || '密码错误'
      showToast(data.error || '密码错误', 'error')
    }
  } catch (e) {
    passwordError.value = e.message || '登录失败'
    showToast('登录失败', 'error')
  }
  store.loginLoading = false
}

defineExpose({ handleLogin })
</script>
