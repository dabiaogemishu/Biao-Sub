<template>
  <div :data-theme="store.theme" class="min-h-screen">
    <div v-if="store.booting" class="min-h-screen"></div>

    <!-- 登录遮罩 -->
    <LoginOverlay v-else-if="!store.isLoggedIn" />

    <!-- 主应用 -->
    <div v-else class="biaosub-shell mx-auto px-3 sm:px-5 py-5 sm:py-8">
      <NavBar @openSettings="store.settingsModal.show = true" />
      <Dashboard />
    </div>

    <!-- 模态框 -->
    <ResourceModal />
    <GroupModal @openNodeSelector="handleOpenNodeSelector" @openClashNodeSelector="handleOpenClashNodeSelector" />
    <TemplateModal />
    <NodeSelectorModal />
    <ClashNodeSelectorModal />
    <PreviewModal />
    <SettingsModal />
    <RemoteModal />

    <!-- Toast -->
    <ToastNotification />
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import { useMainStore } from './stores/main.js'
import { loadResources, loadGroups, loadTemplates, authFetch, readSession, writeSession } from './api/index.js'
import { clearPanelState, listsLoadedSuccessfully } from './utils/session.js'
import { API } from './api/config.js'
import { sameId } from './utils/panel.js'
import { applyDocumentTheme } from './utils/theme.js'

// Layout
import LoginOverlay from './components/layout/LoginOverlay.vue'
import NavBar from './components/layout/NavBar.vue'
import ToastNotification from './components/layout/ToastNotification.vue'

// Views
import Dashboard from './views/Dashboard.vue'

// Modals
import ResourceModal from './components/modals/ResourceModal.vue'
import GroupModal from './components/modals/GroupModal.vue'
import TemplateModal from './components/modals/TemplateModal.vue'
import NodeSelectorModal from './components/modals/NodeSelectorModal.vue'
import ClashNodeSelectorModal from './components/modals/ClashNodeSelectorModal.vue'
import PreviewModal from './components/modals/PreviewModal.vue'
import SettingsModal from './components/modals/SettingsModal.vue'
import RemoteModal from './components/modals/RemoteModal.vue'

const store = useMainStore()

// 初始化
onMounted(async () => {
  // 初始化主题
  const savedTheme = localStorage.getItem('theme') || 'dark'
  store.theme = savedTheme
  applyDocumentTheme(savedTheme)

  // 只恢复本次标签页的会话。旧版本把明文密码放在 localStorage，这里直接清掉。
  localStorage.removeItem('auth_token')
  const token = readSession()
  if (token) {
    const loaded = await Promise.all([loadResources(), loadGroups(), loadTemplates()])
    if (listsLoadedSuccessfully(loaded)) {
      store.isLoggedIn = true
    } else {
      writeSession('')
      store.isLoggedIn = false
      clearPanelState(store)
    }
  }
  store.booting = false
})

// 节点筛选器打开
async function handleOpenNodeSelector(resource) {
  store.nodeSelector.resourceId = resource.id
  store.nodeSelector.resourceName = resource.name
  store.nodeSelector.loading = true
  store.nodeSelector.show = true

  try {
    const res = await authFetch(`${API}/check`, {
      method: 'POST',
      body: { url: resource.url }
    })
    if (res.success) {
      store.nodeSelector.nodes = res.data.nodes || []
      // 恢复已有选择
      const configItem = store.groupForm.config.find(c => sameId(c.subId, resource.id))
      if (configItem && configItem.selectedNodes) {
        store.nodeSelector.tempSelected = [...configItem.selectedNodes]
        store.nodeSelector.selected = 'custom'
      } else {
        store.nodeSelector.tempSelected = store.nodeSelector.nodes.map((_, i) => i)
        store.nodeSelector.selected = 'all'
      }
    }
  } catch (e) {
    store.nodeSelector.nodes = []
  }
  store.nodeSelector.loading = false
}

// Clash 策略组节点选择器打开
async function handleOpenClashNodeSelector(groupIndex) {
  store.clashNodeSelector.currentGroup = groupIndex
  store.clashNodeSelector.loading = true
  store.clashNodeSelector.show = true

  // 收集所有节点名，按资源分组
  const allNodes = []
  const nodesByResource = []
  const targetConfig = store.groupForm.config

  for (const item of targetConfig) {
    const resource = store.resources.find(r => sameId(r.id, item.subId))
    if (resource) {
      try {
        const res = await authFetch(`${API}/check`, { method: 'POST', body: { url: resource.url } })
        if (res.success && res.data.nodes) {
          const resourceNodes = []
          res.data.nodes.forEach(n => {
            if (n.name && !allNodes.includes(n.name)) {
              allNodes.push(n.name)
              resourceNodes.push(n.name)
            }
          })
          nodesByResource.push({
            subId: resource.id,
            name: resource.name,
            type: resource.type,  // 'node' | 'group' | 'remote'
            nodes: resourceNodes
          })
        }
      } catch (e) { /* 忽略 */ }
    }
  }

  store.clashNodeSelector.allNodeNames = allNodes
  store.clashNodeSelector.nodesByResource = nodesByResource
  store.clashNodeSelector.allGroupNames = store.groupForm.clash_config.groups.map(g => g.name).filter(Boolean)

  // 恢复已有选择
  const pg = store.groupForm.clash_config.groups[groupIndex]
  store.clashNodeSelector.tempSelected = pg && pg.proxies ? [...pg.proxies] : []

  store.clashNodeSelector.loading = false
}
</script>
