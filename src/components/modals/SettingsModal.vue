<template>
  <dialog class="modal" :class="{ 'modal-open': store.settingsModal.show }">
    <div class="modal-box glass-panel max-w-xl max-h-[90vh] overflow-y-auto">
      <h3 class="font-bold text-xl text-adaptive-white mb-6 flex items-center gap-2">
        <i class="fa-solid fa-gear text-primary"></i> 系统设置
      </h3>

      <!-- 数据管理 -->
      <div class="mb-6">
        <h4 class="font-bold text-sm text-adaptive-white mb-2">数据管理</h4>
        <p class="text-xs text-adaptive-muted mb-3">导出或恢复本面板里的资源、聚合组和模板。备份可以带上代理的主机和端口，但不会写入代理密码。默认导出明文，请妥善保管。也可以选在这台设备上用口令加密后再下载，口令不会发到服务器；口令忘了就解不开。</p>
        <label class="flex items-center gap-2 mb-2 cursor-pointer">
          <input v-model="encryptExport" type="checkbox" class="checkbox checkbox-sm checkbox-primary" />
          <span class="text-sm">用口令加密后再导出（可选）</span>
        </label>
        <div v-if="encryptExport" class="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
          <input v-model="exportPassword" type="password" class="input input-bordered bg-adaptive-input input-sm" placeholder="加密口令" autocomplete="new-password" />
          <input v-model="exportPassword2" type="password" class="input input-bordered bg-adaptive-input input-sm" placeholder="再输入一次" autocomplete="new-password" />
        </div>
        <div class="flex flex-wrap gap-2 mb-4">
          <button type="button" @click="exportBackup" class="btn btn-sm btn-outline btn-primary gap-1" :disabled="exporting">
            <i class="fa-solid fa-download"></i> {{ exporting ? '导出中...' : '导出备份' }}
          </button>
        </div>
        <h5 class="font-bold text-xs text-adaptive-white mb-2">导入备份</h5>
        <p class="text-xs text-adaptive-muted mb-3">下面的覆盖或追加只影响导入，不会改变导出内容。</p>
        <div class="flex flex-wrap gap-3 mb-3">
          <label class="flex items-center gap-2 cursor-pointer">
            <input v-model="restoreMode" type="radio" class="radio radio-sm radio-primary" value="overwrite" />
            <span class="text-sm">覆盖当前数据</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input v-model="restoreMode" type="radio" class="radio radio-sm radio-primary" value="append" />
            <span class="text-sm">追加到当前数据</span>
          </label>
        </div>
        <p class="text-xs text-adaptive-muted mb-3">{{ restoreMode === 'append' ? '追加会保留现有内容，把备份里的项目加进来。追加的聚合组会生成新的订阅链接，并指向这次一起导入的资源。' : '覆盖会把当前的资源、聚合组和模板替换成备份里的内容。' }}</p>
        <label class="flex items-center gap-2 mb-3 cursor-pointer">
          <input v-model="restoreProxy" type="checkbox" class="checkbox checkbox-sm checkbox-primary" />
          <span class="text-sm">如果备份里有代理设置，一并恢复主机和端口（不含密码）</span>
        </label>
        <div class="flex flex-wrap gap-2">
          <button type="button" @click="triggerImport" class="btn btn-sm btn-outline btn-secondary gap-1">
            <i class="fa-solid fa-upload"></i> 导入备份
          </button>
          <input ref="importFileRef" type="file" class="hidden" accept=".json,application/json" @change="importBackup" />
        </div>
        <div v-if="pendingEncrypted" class="mt-3 p-3 rounded-xl border border-panel-border bg-adaptive-input">
          <p class="text-sm text-adaptive-white mb-2">这份备份已加密。请输入导出时的口令后再导入。</p>
          <input v-model="importPassword" type="password" class="input input-bordered bg-adaptive-input input-sm w-full mb-3" placeholder="备份口令" autocomplete="off" />
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-sm btn-secondary" :disabled="importing" @click="confirmEncryptedImport">{{ importing ? '导入中...' : '解密并导入' }}</button>
            <button type="button" class="btn btn-sm btn-ghost" @click="cancelEncryptedImport">取消</button>
          </div>
        </div>
      </div>

      <!-- 远程订阅代理 -->
      <div class="mb-6">
        <h4 class="font-bold text-sm text-adaptive-white mb-2">远程订阅代理（可选）</h4>
        <p class="text-xs text-adaptive-muted mb-3">只用来拉取和刷新远程订阅，登录和公开订阅地址不走这里。请填写一个能从公网访问的 SOCKS5 代理（不支持 UDP）。导出备份不会带上代理密码。</p>
        <label class="flex items-center gap-2 mb-3 cursor-pointer">
          <input v-model="proxy.enabled" type="checkbox" class="toggle toggle-primary toggle-sm" />
          <span class="text-sm text-adaptive-white">启用 SOCKS5</span>
        </label>
        <div class="flex gap-2 mb-2">
          <input v-model="proxy.uri" type="text" class="input input-bordered bg-adaptive-input input-sm flex-1" placeholder="socks5://用户名:密码@主机:端口" autocomplete="off" />
          <button type="button" class="btn btn-sm btn-outline" @click="applyProxyUri">从链接填入</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
          <input v-model="proxy.host" type="text" class="input input-bordered bg-adaptive-input input-sm sm:col-span-2" placeholder="主机" autocomplete="off" />
          <input v-model="proxy.port" type="number" min="1" max="65535" class="input input-bordered bg-adaptive-input input-sm" placeholder="端口" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
          <input v-model="proxy.username" type="text" class="input input-bordered bg-adaptive-input input-sm" placeholder="用户名，可空" autocomplete="off" />
          <input v-model="proxy.password" type="password" class="input input-bordered bg-adaptive-input input-sm" :placeholder="proxy.hasPassword && !proxy.clearPassword ? '已保存，留空则不修改' : '密码，可空'" autocomplete="new-password" />
        </div>
        <p v-if="proxy.hasPassword && !proxy.clearPassword" class="text-xs text-adaptive-muted mb-2">已保存密码。只改主机或端口时不用重填。</p>
        <p v-if="proxy.clearPassword" class="text-xs text-adaptive-muted mb-2">保存后会清除已存的用户名和密码。</p>
        <p v-if="proxy.error" class="text-sm text-error mb-2">{{ proxy.error }}</p>
        <p v-if="proxy.ok" class="text-sm text-success mb-2">{{ proxy.ok }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-primary" :disabled="proxy.saving" @click="saveProxy">保存代理</button>
          <button type="button" class="btn btn-sm btn-outline" :disabled="proxy.testing" @click="testProxy">测试连接</button>
          <button type="button" class="btn btn-sm btn-ghost" @click="clearProxyCredentials">清除账号密码</button>
        </div>
      </div>

      <!-- 登录会话 -->
      <div class="mb-6">
        <h4 class="font-bold text-sm text-adaptive-white mb-2">登录会话</h4>
        <p class="text-xs text-adaptive-muted mb-3">登录时如果勾选了「记住登录」，这个浏览器会在 12 小时内保持登录；关掉标签页也不会退出。作废后，所有已登录的浏览器都需要重新输入管理密码。不用去 Cloudflare 控制台改密钥。</p>
        <button type="button" class="btn btn-sm btn-outline btn-warning" :disabled="revoking" @click="revokeSessions">
          {{ revoking ? '处理中...' : '作废全部登录会话' }}
        </button>
      </div>

      <!-- 关于 -->
      <div class="mb-6">
        <h4 class="font-bold text-sm text-adaptive-white mb-2">关于</h4>
        <p class="text-sm text-adaptive-muted">BiaoSUB v3.0 - Cloudflare Pages + D1</p>
        <p class="text-xs text-adaptive-muted mt-1">把自建节点和机场订阅合成一条给客户端用的订阅</p>
      </div>

      <div class="modal-action">
        <button class="btn btn-ghost" @click="store.settingsModal.show = false">关闭</button>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop" @click="store.settingsModal.show = false"></form>
  </dialog>
</template>

<script setup>
import { reactive, ref, watch } from 'vue'
import { useMainStore } from '../../stores/main.js'
import { authFetch, loadResources, loadGroups, loadTemplates, writeSession } from '../../api/index.js'
import { showToast } from '../../utils/helpers.js'
import { decryptBackup, encryptBackup, isEncryptedBackup } from '../../utils/backup-crypto.js'
import { clearPanelState } from '../../utils/session.js'
import { API } from '../../api/config.js'
import { parseSocks5Uri } from '../../../functions/_lib/proxy-settings.js'

const store = useMainStore()
const importFileRef = ref(null)
const restoreMode = ref('overwrite')
const restoreProxy = ref(true)
const revoking = ref(false)
const encryptExport = ref(false)
const exportPassword = ref('')
const exportPassword2 = ref('')
const exporting = ref(false)
const importPassword = ref('')
const pendingEncrypted = ref(null)
const importing = ref(false)
const proxy = reactive({
  enabled: false,
  uri: '',
  host: '',
  port: 1080,
  username: '',
  password: '',
  hasPassword: false,
  clearPassword: false,
  error: '',
  ok: '',
  saving: false,
  testing: false
})

watch(() => store.settingsModal.show, (open) => {
  if (open) loadProxySettings()
  else {
    proxy.password = ''
    exportPassword.value = ''
    exportPassword2.value = ''
    importPassword.value = ''
    pendingEncrypted.value = null
  }
})

function proxyPayload() {
  const body = {
    enabled: proxy.enabled,
    host: proxy.host,
    port: Number(proxy.port),
    username: proxy.username,
    clearPassword: proxy.clearPassword
  }
  if (proxy.password) body.password = proxy.password
  return body
}

async function loadProxySettings() {
  proxy.error = ''
  proxy.ok = ''
  try {
    const res = await authFetch(`${API}/settings/proxy`)
    if (!res.success) {
      proxy.error = res.error || '读取代理设置失败'
      return
    }
    const data = res.data || {}
    proxy.enabled = !!data.enabled
    proxy.host = data.host || ''
    proxy.port = data.port || 1080
    proxy.username = data.username || ''
    proxy.password = ''
    proxy.hasPassword = !!data.hasPassword
    proxy.clearPassword = false
    proxy.uri = ''
  } catch (error) {
    proxy.error = error.message || '读取代理设置失败'
  }
}

function applyProxyUri() {
  proxy.error = ''
  proxy.ok = ''
  try {
    const parsed = parseSocks5Uri(proxy.uri)
    proxy.host = parsed.host
    proxy.port = parsed.port
    const hasUserinfo = proxy.uri.includes('@')
    if (hasUserinfo) {
      proxy.username = parsed.username
      proxy.password = parsed.password
      proxy.clearPassword = !parsed.password
      if (!parsed.password) proxy.hasPassword = false
    }
    proxy.uri = ''
    proxy.ok = hasUserinfo ? '已填入链接里的主机和账号，保存后生效' : '已填入链接里的主机，保存后生效'
  } catch (error) {
    proxy.error = error.message
  }
}

function clearProxyCredentials() {
  proxy.username = ''
  proxy.password = ''
  proxy.hasPassword = false
  proxy.clearPassword = true
  proxy.error = ''
  proxy.ok = '已标记清除账号密码，保存后生效'
}

async function saveProxy() {
  proxy.saving = true
  proxy.error = ''
  proxy.ok = ''
  try {
    const res = await authFetch(`${API}/settings/proxy`, { method: 'PUT', body: proxyPayload() })
    if (!res.success) {
      proxy.error = res.error || '保存失败'
      showToast(proxy.error, 'error')
      return
    }
    proxy.password = ''
    proxy.hasPassword = !!res.data?.hasPassword
    proxy.clearPassword = false
    proxy.ok = '代理设置已保存'
    showToast('代理设置已保存')
  } catch (error) {
    proxy.error = error.message || '保存失败'
    showToast(proxy.error, 'error')
  } finally {
    proxy.saving = false
  }
}

async function testProxy() {
  proxy.testing = true
  proxy.error = ''
  proxy.ok = ''
  try {
    const res = await authFetch(`${API}/settings/proxy/test`, { method: 'POST', body: proxyPayload() })
    if (!res.success) {
      proxy.error = res.error || '代理连接失败'
      showToast(proxy.error, 'error')
      return
    }
    proxy.ok = res.data?.message || '代理连接成功'
    showToast(proxy.ok)
  } catch (error) {
    proxy.error = error.message || '代理连接失败'
    showToast(proxy.error, 'error')
  } finally {
    proxy.testing = false
  }
}

function downloadJson(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

async function exportBackup() {
  if (encryptExport.value) {
    if (!exportPassword.value) {
      showToast('请输入加密口令', 'error')
      return
    }
    if (exportPassword.value !== exportPassword2.value) {
      showToast('两次输入的口令不一致', 'error')
      return
    }
  } else if (!confirm('备份文件包含全部节点和订阅链接，是明文，请妥善保管。确定导出吗？')) {
    return
  }
  exporting.value = true
  try {
    const data = await authFetch(`${API}/backup`)
    if (!data.success) {
      showToast(data.error || '导出失败', 'error')
      return
    }
    const day = new Date().toISOString().slice(0, 10)
    if (encryptExport.value) {
      const envelope = await encryptBackup(data.data, exportPassword.value)
      downloadJson(envelope, `biaosub-backup-${day}.encrypted.json`)
      exportPassword.value = ''
      exportPassword2.value = ''
      showToast('加密备份已导出。请记住口令，丢失后无法恢复。')
    } else {
      downloadJson(data.data, `biaosub-backup-${day}.json`)
      showToast('备份已导出到下载文件')
    }
  } catch (e) {
    showToast(e.message || '导出失败', 'error')
  } finally {
    exporting.value = false
  }
}

function triggerImport() {
  importFileRef.value?.click()
}

async function revokeSessions() {
  if (!confirm('作废后，所有已登录的浏览器都要重新登录。确定继续吗？')) return
  revoking.value = true
  try {
    const res = await authFetch(`${API}/sessions/revoke`, { method: 'POST', body: {} })
    if (!res.success) {
      showToast(res.error || '操作失败', 'error')
      return
    }
    store.isLoggedIn = false
    store.settingsModal.show = false
    writeSession('')
    clearPanelState(store)
    showToast('已作废全部登录会话，请重新登录')
  } catch (error) {
    store.isLoggedIn = false
    store.settingsModal.show = false
    writeSession('')
    clearPanelState(store)
    showToast('已作废全部登录会话，请重新登录')
  } finally {
    revoking.value = false
  }
}

function confirmRestore(data) {
  const countText = `${(data.items || []).length} 个资源、${(data.groups || []).length} 个聚合组、${(data.templates || []).length} 个模板`
  const hasProxy = !!(data.proxy && (data.proxy.host || data.proxy.enabled || data.includesProxy))
  const modeLabel = restoreMode.value === 'append' ? '追加到当前数据' : '覆盖当前数据'
  const proxyNote = restoreProxy.value && hasProxy ? '并尝试恢复代理主机和端口（密码仍需在本页重新填写或保留现有密码）。' : '不恢复代理设置。'
  return confirm(`确认把备份${modeLabel}？备份中有 ${countText}。${proxyNote}`)
}

async function restorePayload(data) {
  const res = await authFetch(`${API}/restore`, {
    method: 'POST',
    body: { ...data, mode: restoreMode.value, includeProxy: restoreProxy.value }
  })
  if (res.success) {
    showToast(restoreMode.value === 'append' ? '备份已追加' : '备份已恢复，当前数据已被替换')
    loadResources()
    loadGroups()
    loadTemplates()
  } else {
    showToast('导入失败: ' + (res.error || ''), 'error')
  }
}

async function importBackup(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return

  try {
    const text = await file.text()
    const data = JSON.parse(text)
    if (isEncryptedBackup(data)) {
      pendingEncrypted.value = data
      importPassword.value = ''
      showToast('请输入这份加密备份的口令')
      return
    }
    if (!confirmRestore(data)) return
    await restorePayload(data)
  } catch (e) {
    showToast('备份文件格式不对，请选择本面板导出的 JSON 文件', 'error')
  }
}

async function confirmEncryptedImport() {
  if (!pendingEncrypted.value) return
  if (!importPassword.value) {
    showToast('请输入备份口令', 'error')
    return
  }
  importing.value = true
  try {
    const data = await decryptBackup(pendingEncrypted.value, importPassword.value)
    if (!confirmRestore(data)) return
    await restorePayload(data)
    pendingEncrypted.value = null
    importPassword.value = ''
  } catch (error) {
    showToast(error.message || '解密失败', 'error')
  } finally {
    importing.value = false
  }
}

function cancelEncryptedImport() {
  pendingEncrypted.value = null
  importPassword.value = ''
}
</script>
