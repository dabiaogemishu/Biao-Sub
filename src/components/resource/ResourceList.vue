<template>
  <div>
    <!-- 操作栏 -->
    <div class="flex flex-wrap gap-2 mb-4 sm:mb-6 items-center">
      <label class="input input-bordered input-sm sm:input-md bg-adaptive-input flex items-center gap-2 flex-1 min-w-[12rem] max-w-md">
        <i class="fa-solid fa-magnifying-glass text-adaptive-muted text-xs"></i>
        <input v-model="store.resourceQuery" type="search" class="grow bg-transparent outline-none" placeholder="搜索节点、节点组或订阅名称" />
      </label>
      <button class="btn btn-primary btn-sm sm:btn-md gap-2 shadow-lg tooltip tooltip-bottom" data-tip="粘贴节点分享链接，或把多条节点收成一个节点组" @click="openAddResource">
        <i class="fa-solid fa-plus"></i> 添加资源
      </button>
      <button class="btn btn-secondary btn-sm sm:btn-md gap-2 shadow-lg tooltip tooltip-bottom" data-tip="填写机场订阅地址，在线拉取节点" @click="$emit('openRemote')">
        <i class="fa-solid fa-globe"></i> 远程订阅
      </button>
      <button v-if="remoteCount" class="btn btn-sm sm:btn-md gap-2 btn-outline" :disabled="refreshingAll" @click="refreshAllRemotes">
        <i class="fa-solid fa-rotate"></i> {{ refreshingAll ? '正在刷新...' : '刷新全部远程订阅' }}
      </button>
      <button class="btn btn-sm sm:btn-md gap-2" :class="store.batchMode ? 'btn-warning' : 'btn-ghost'" @click="toggleBatch">
        <i class="fa-solid fa-check-double"></i> {{ store.batchMode ? '退出批量' : '批量操作' }}
      </button>
      <button v-if="store.batchMode && store.selectedResources.length > 0"
        class="btn btn-error btn-sm sm:btn-md gap-2" @click="batchDelete">
        <i class="fa-solid fa-trash"></i> 删除 ({{ store.selectedResources.length }})
      </button>
      <div v-if="store.batchMode" class="flex gap-2">
        <button class="btn btn-xs btn-ghost" @click="selectAll">全选</button>
        <button class="btn btn-xs btn-ghost" @click="store.selectedResources = []">取消</button>
      </div>
    </div>
    <p class="text-xs text-adaptive-muted mb-3">「添加资源」用来粘贴节点链接；「远程订阅」用来填写机场订阅地址。要给客户端用时，再到「聚合组」里组合并复制链接。</p>
    <div v-if="store.resources.length && !store.groups.length" class="alert border border-accent/30 bg-accent/10 text-adaptive-white mb-4 py-3">
      <div class="flex flex-wrap items-center gap-2 w-full">
        <span class="text-sm flex-1 min-w-[16rem]">资源已经在资源池里了。要给客户端用，还需要做成一条订阅链接。</span>
        <button type="button" class="btn btn-accent btn-sm" @click="startGroupFromResources(store.resources)">用已有资源做成订阅</button>
      </div>
    </div>
    <!-- 筛选按钮 -->
    <div class="flex gap-2 mb-4 flex-wrap">
      <button class="btn btn-xs gap-1" :class="store.resourceFilter === 'all' ? 'btn-primary' : 'btn-ghost border border-panel-border'" @click="store.resourceFilter = 'all'">
        全部 <span class="badge badge-xs">{{ store.resources.length }}</span>
      </button>
      <button class="btn btn-xs gap-1" :class="store.resourceFilter === 'node' ? 'btn-primary' : 'btn-ghost border border-panel-border'" @click="store.resourceFilter = 'node'">
        <i class="fa-solid fa-server"></i> 自建节点 <span class="badge badge-xs">{{ store.stats.nodeCount }}</span>
      </button>
      <button class="btn btn-xs gap-1" :class="store.resourceFilter === 'group' ? 'btn-warning' : 'btn-ghost border border-panel-border'" @click="store.resourceFilter = 'group'">
        <i class="fa-solid fa-folder-tree"></i> 节点组 <span class="badge badge-xs">{{ store.stats.groupCount }}</span>
      </button>
      <button class="btn btn-xs gap-1" :class="store.resourceFilter === 'remote' ? 'btn-success' : 'btn-ghost border border-panel-border'" @click="store.resourceFilter = 'remote'">
        <i class="fa-solid fa-cloud-arrow-down"></i> 远程订阅 <span class="badge badge-xs">{{ store.stats.remoteCount }}</span>
      </button>
      <button v-if="attentionCount || store.resourceFilter === 'attention'" type="button" class="btn btn-xs gap-1" :class="store.resourceFilter === 'attention' ? 'btn-error' : 'btn-ghost border border-error/40 text-error'" @click="store.resourceFilter = 'attention'">
        <i class="fa-solid fa-bell"></i> 需要关注 <span class="badge badge-xs">{{ attentionCount }}</span>
      </button>
    </div>

    <!-- 资源列表 -->
    <div ref="resourceListRef" class="grid gap-3 sm:gap-4">
      <div v-for="r in filteredResources" :key="r.id"
        class="card glass-panel hover:shadow-xl transition-all duration-300 group border border-transparent hover:border-primary/30"
        :class="{ 'just-saved': isHighlighted(r.id) }"
        :data-id="r.id">
        <div class="card-body p-3 sm:p-4">
          <div class="flex items-start gap-2 sm:gap-3">
            <!-- 批量选择 -->
            <div v-if="store.batchMode" class="pt-1">
              <input type="checkbox" class="checkbox checkbox-primary checkbox-sm"
                :checked="store.selectedResources.includes(r.id)"
                @change="toggleSelect(r.id)" />
            </div>
            <!-- 拖拽手柄与上移下移 -->
            <div v-if="!store.batchMode" class="flex flex-col items-center gap-0.5 pt-0.5 flex-shrink-0">
              <div class="drag-handle hidden sm:block opacity-30 group-hover:opacity-100 transition-opacity cursor-grab" title="拖拽排序">
                <i class="fa-solid fa-grip-vertical text-adaptive-muted"></i>
              </div>
              <button type="button" class="btn btn-ghost btn-xs btn-square min-h-0 h-6 w-6" :disabled="!canMoveResource(r, -1)" @click.stop="moveResource(r, -1)" aria-label="上移这份资源" title="上移">
                <i class="fa-solid fa-chevron-up text-[10px]"></i>
              </button>
              <button type="button" class="btn btn-ghost btn-xs btn-square min-h-0 h-6 w-6" :disabled="!canMoveResource(r, 1)" @click.stop="moveResource(r, 1)" aria-label="下移这份资源" title="下移">
                <i class="fa-solid fa-chevron-down text-[10px]"></i>
              </button>
            </div>
            <!-- 图标 -->
            <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center flex-shrink-0"
              :class="r.type === 'node' ? 'bg-primary/20 text-primary' : r.type === 'remote' ? 'bg-success/20 text-success' : r.type === 'group' ? 'bg-warning/20 text-warning' : 'bg-secondary/20 text-secondary'">
              <i :class="r.type === 'node' ? 'fa-solid fa-server' : r.type === 'remote' ? 'fa-solid fa-cloud-arrow-down' : r.type === 'group' ? 'fa-solid fa-folder-tree' : 'fa-solid fa-plane'" class="text-sm sm:text-base"></i>
            </div>
            <!-- 信息：点击名称即可查看节点 -->
            <div class="flex-1 min-w-0 cursor-pointer" @click="openPreview(r)">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="font-bold text-adaptive-white text-sm sm:text-base truncate max-w-[200px] sm:max-w-none">{{ r.name }}</h3>
                <span class="badge badge-sm"
                  :class="r.type === 'node' ? 'badge-primary' : r.type === 'remote' ? 'badge-success' : r.type === 'group' ? 'badge-warning' : 'badge-secondary'">
                  {{ r.type === 'node' ? '自建' : r.type === 'remote' ? '远程订阅' : r.type === 'group' ? '节点组' : '订阅' }}
                </span>
                <span v-if="r.info && r.info.nodeCount" class="badge badge-ghost badge-sm">
                  <i class="fa-solid fa-diagram-project mr-1"></i> {{ r.info.nodeCount }}个节点
                </span>
                <span v-if="resourceUsageLabel(r.id, store.groups)" class="badge badge-ghost badge-sm" :title="resourceUsageTitle(r.id, store.groups)">
                  <i class="fa-solid fa-layer-group mr-1"></i> {{ resourceUsageLabel(r.id, store.groups) }}
                </span>
                <span v-if="trafficText(r)" class="badge badge-sm" :class="trafficClass(r)">{{ trafficText(r) }}</span>
                <span v-if="refreshText(r)" class="badge badge-sm" :class="refreshFailed(r) ? 'badge-error' : 'badge-ghost'">{{ refreshText(r) }}</span>
                <span v-if="getUADisplay(r)" class="badge badge-xs sm:badge-sm" :class="getUADisplay(r).class">
                  {{ getUADisplay(r).text }}
                </span>
                <span v-if="isHighlighted(r.id)" class="badge badge-primary badge-sm">刚保存</span>
              </div>

            </div>
            <!-- 操作按钮 -->
            <div class="flex gap-1 sm:gap-1 flex-shrink-0">
              <button type="button" v-if="r.type === 'remote'" @click="$emit('refreshRemote', r)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" data-tip="重新拉取这份机场订阅的最新节点" title="重新拉取这份机场订阅的最新节点" aria-label="刷新这份远程订阅">
                <i class="fa-solid fa-rotate"></i>
              </button>
              <button type="button" v-if="r.type === 'group'" @click="openAppendGroup(r)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" data-tip="向这个节点组追加节点链接" title="向这个节点组追加节点链接" aria-label="向这个节点组追加节点链接">
                <i class="fa-solid fa-plus"></i>
              </button>
              <button type="button" @click="openPreview(r)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" data-tip="查看、改名、排序、删除里面的节点，节点组还可以追加链接" title="查看、改名、排序、删除里面的节点" aria-label="查看这份资源里的节点">
                <i class="fa-solid fa-eye"></i>
              </button>
              <button type="button" v-if="!store.batchMode" @click.stop="startGroupFromResources([r])" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" data-tip="用默认模板把这份资源做成一条订阅，保存后即可复制链接" title="用默认模板把这份资源做成一条订阅，保存后即可复制链接" aria-label="用这份资源做成订阅">
                <i class="fa-solid fa-link"></i>
              </button>
              <button type="button" @click="openEditResource(r)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" :data-tip="r.type === 'group' ? '改名称，或追加节点链接' : r.type === 'remote' ? '改这份远程订阅的名称' : '编辑这份资源'" :title="r.type === 'group' ? '改名称，或追加节点链接' : r.type === 'remote' ? '改这份远程订阅的名称' : '编辑这份资源'" :aria-label="r.type === 'group' ? '改名称，或追加节点链接' : r.type === 'remote' ? '改这份远程订阅的名称' : '编辑这份资源'">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" @click="deleteResource(r.id)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm text-error tooltip" data-tip="删除这份资源" title="删除这份资源" aria-label="删除这份资源">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="!store.resourcesReady" class="text-center py-16">
      <span class="loading loading-spinner loading-md text-primary"></span>
      <p class="text-adaptive-muted mt-3">正在加载资源...</p>
    </div>
    <div v-else-if="store.resourcesFailed" class="text-center py-16">
      <p class="text-error text-lg mb-4">资源加载失败，请再试一次</p>
      <button class="btn btn-primary btn-sm" @click="retryLoad">重新加载</button>
    </div>
    <div v-else-if="store.resources.length === 0" class="text-center py-16">
      <i class="fa-solid fa-box-open text-6xl text-adaptive-muted opacity-30 mb-4"></i>
      <p class="text-adaptive-muted text-lg">还没有资源。先点上面的「添加资源」粘贴节点，或点「远程订阅」导入机场链接。</p>
    </div>
    <div v-else-if="filteredResources.length === 0" class="text-center py-12">
      <p class="text-adaptive-muted mb-3">没有符合筛选或搜索条件的资源</p>
      <button class="btn btn-sm btn-ghost" @click="clearViewFilters">清除筛选和搜索</button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useMainStore } from '../../stores/main.js'
import { authFetch, loadGroups, loadResources, openResourcePreview } from '../../api/index.js'
import { trafficSummary, trafficBadgeClass, refreshStatusText, canSwapVisible, swapVisibleNeighbors, moveItem, resourceNeedsAttention, resourceUsageLabel, resourceUsageTitle, resourceDeleteConfirmText } from '../../utils/panel.js'
import { showToast, startGroupFromResources } from '../../utils/helpers.js'
import { API } from '../../api/config.js'

const store = useMainStore()
const resourceListRef = ref(null)
const refreshingAll = ref(false)
const remoteCount = computed(() => store.resources.filter(item => item.type === 'remote').length)

const emit = defineEmits(['openRemote', 'refreshRemote'])

const attentionCount = computed(() => store.resources.filter(item => resourceNeedsAttention(item)).length)

const filteredResources = computed(() => {
  const query = String(store.resourceQuery || '').trim().toLowerCase()
  return store.resources.filter(r => {
    if (store.resourceFilter === 'attention') {
      if (!resourceNeedsAttention(r)) return false
    } else if (store.resourceFilter !== 'all' && r.type !== store.resourceFilter) {
      return false
    }
    if (!query) return true
    return String(r.name || '').toLowerCase().includes(query)
  })
})

function isHighlighted(id) {
  return store.highlightedResourceIds.includes(String(id))
}

function clearViewFilters() {
  store.resourceFilter = 'all'
  store.resourceQuery = ''
}

async function retryLoad() {
  store.resourcesReady = false
  await loadResources()
}

function trafficText(r) {
  return trafficSummary(r?.info) || ''
}

function trafficClass(r) {
  return trafficBadgeClass(r?.info)
}

function visibleResourceIds() {
  return filteredResources.value.map(item => item.id)
}

function isResourceViewFiltered() {
  return store.resourceFilter !== 'all' || Boolean(String(store.resourceQuery || '').trim())
}

function canMoveResource(r, direction) {
  return canSwapVisible(visibleResourceIds(), r.id, direction)
}

async function moveResource(r, direction) {
  const next = swapVisibleNeighbors(store.resources, visibleResourceIds(), r.id, direction)
  if (next.map(item => item.id).join() === store.resources.map(item => item.id).join()) return
  const previous = store.resources
  store.resources = next
  try {
    const res = await authFetch(`${API}/subs/reorder`, { method: 'POST', body: { order: next.map(item => item.id) } })
    if (!res.success) {
      store.resources = previous
      showToast(res.error || '排序保存失败', 'error')
    }
  } catch {
    store.resources = previous
    showToast('排序保存失败', 'error')
  }
}

function refreshText(r) {
  if (r.type !== 'remote') return ''
  return refreshStatusText(r.info)
}

function refreshFailed(r) {
  return r?.info && r.info.lastRefreshOk === false
}

async function refreshAllRemotes() {
  if (!remoteCount.value || refreshingAll.value) return
  refreshingAll.value = true
  try {
    const res = await authFetch(`${API}/remote/refresh-all`, { method: 'POST', body: {} })
    if (!res.success) {
      showToast(res.error || '刷新失败', 'error')
      return
    }
    await Promise.all([loadResources(), loadGroups()])
    const fail = Number(res.fail || 0)
    const ok = Number(res.ok || 0)
    if (fail && ok) showToast(`已刷新 ${ok} 条，失败 ${fail} 条`, 'error')
    else if (fail) showToast(`刷新失败 ${fail} 条，已保留原来的节点`, 'error')
    else showToast(ok ? `已刷新 ${ok} 条远程订阅` : '没有需要刷新的远程订阅')
  } catch {
    showToast('刷新失败', 'error')
  } finally {
    refreshingAll.value = false
  }
}

function getUADisplay(r) {
  if (r.type !== 'remote') return null
  try {
    const p = typeof r.params === 'string' ? JSON.parse(r.params) : (r.params || {})
    const ua = p.ua || 'clash-verge/v1.7.7' // 默认视为 Clash
    
    if (ua.includes('v2rayNG')) return { text: 'v2rayNG', class: 'badge-info badge-outline' }
    if (ua.includes('ClashMeta')) return { text: 'Clash Meta', class: 'badge-warning badge-outline' }
    if (ua.includes('clash-verge')) return { text: 'Clash', class: 'badge-primary badge-outline' }
    
    return { text: '其他客户端', class: 'badge-ghost' }
  } catch (e) { return null }
}

function openAddResource() {
  store.resourceForm = { name: '', url: '', type: 'node', source_url: '', appendUrl: '' }
  store.resourceModal.isEdit = false
  store.resourceModal.show = true
}

function openPreview(r) {
  store.previewModal.appendOpen = false
  openResourcePreview(r)
}

function openAppendGroup(r) {
  store.previewModal.appendOpen = true
  openResourcePreview(r, { append: true })
}

function openEditResource(r) {
  store.resourceForm = {
    id: r.id,
    name: r.name,
    url: r.url,
    type: r.type,
    source_url: r.source_url || '',
    appendUrl: ''
  }
  store.resourceModal.isEdit = true
  store.resourceModal.show = true
}

function toggleBatch() {
  store.batchMode = !store.batchMode
  if (!store.batchMode) store.selectedResources = []
}

function toggleSelect(id) {
  const idx = store.selectedResources.indexOf(id)
  if (idx === -1) store.selectedResources.push(id)
  else store.selectedResources.splice(idx, 1)
}

function selectAll() {
  store.selectedResources = filteredResources.value.map(r => r.id)
}

async function deleteResource(id) {
  if (!confirm(resourceDeleteConfirmText(id, store.groups))) return
  try {
    const res = await authFetch(`${API}/subs/${id}`, { method: 'DELETE' })
    if (!res.success) { showToast(res.error || '删除失败', 'error'); return }
    store.resources = store.resources.filter(item => String(item.id) !== String(id))
    showToast('已删除')
    await Promise.all([loadResources(), loadGroups()])
  } catch (e) { showToast('删除失败', 'error') }
}

async function batchDelete() {
  if (!confirm(resourceDeleteConfirmText(store.selectedResources, store.groups))) return
  const ids = store.selectedResources.map(id => String(id))
  try {
    const res = await authFetch(`${API}/subs/delete`, { method: 'POST', body: { ids: store.selectedResources } })
    if (!res.success) { showToast(res.error || '删除失败', 'error'); return }
    store.resources = store.resources.filter(item => !ids.includes(String(item.id)))
    store.selectedResources = []
    store.batchMode = false
    showToast('已删除选中的资源')
    await Promise.all([loadResources(), loadGroups()])
  } catch (e) { showToast('删除失败', 'error') }
}

// Sortable
let sortableInstance = null
async function initSortable() {
  if (sortableInstance) {
    sortableInstance.destroy()
    sortableInstance = null
  }
  if (!resourceListRef.value || store.batchMode || isResourceViewFiltered()) return
  try {
    const { default: Sortable } = await import('sortablejs')
    sortableInstance = new Sortable(resourceListRef.value, {
      handle: '.drag-handle',
      animation: 150,
      ghostClass: 'sortable-ghost',
      dragClass: 'sortable-drag',
      onEnd: async (evt) => {
        if (store.batchMode || isResourceViewFiltered()) return
        if (evt.oldIndex == null || evt.newIndex == null || evt.oldIndex === evt.newIndex) return
        const previous = store.resources.slice()
        const ordered = moveItem(previous, evt.oldIndex, evt.newIndex)
        store.resources = ordered
        try {
          const res = await authFetch(`${API}/subs/reorder`, { method: 'POST', body: { order: ordered.map(item => item.id) } })
          if (!res.success) {
            store.resources = previous
            showToast(res.error || '排序保存失败', 'error')
          }
        } catch (e) {
          store.resources = previous
          showToast('排序保存失败', 'error')
        }
        await nextTick()
        initSortable()
      }
    })
  } catch (e) { console.error('Sortable init failed:', e) }
}

async function scrollToHighlighted() {
  const id = store.highlightedResourceIds[0]
  if (!id || !resourceListRef.value) return
  await nextTick()
  const el = resourceListRef.value.querySelector(`[data-id="${id}"]`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

onMounted(() => { nextTick(initSortable) })
watch(() => store.resources.length, () => { nextTick(initSortable) })
watch(() => store.resourceQuery, () => { nextTick(initSortable) })
watch(() => store.resourceFilter, () => { nextTick(initSortable) })
watch(() => store.batchMode, () => { nextTick(initSortable) })
watch(() => store.highlightedResourceIds.slice(), () => { scrollToHighlighted() })
</script>
