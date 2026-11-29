<template>
  <div>
    <!-- 操作栏 -->
    <div class="flex flex-wrap gap-2 mb-4 sm:mb-6 items-center">
      <button class="btn btn-accent btn-sm sm:btn-md gap-2 shadow-lg" @click="openAddGroup">
        <i class="fa-solid fa-plus"></i> 新建聚合组
      </button>
      <label v-if="store.groups.length" class="input input-bordered input-sm sm:input-md bg-adaptive-input flex items-center gap-2 flex-1 min-w-[12rem] max-w-md">
        <i class="fa-solid fa-magnifying-glass text-adaptive-muted text-xs"></i>
        <input v-model="groupQuery" type="search" class="grow bg-transparent outline-none" placeholder="搜索聚合组名称" />
      </label>
      <button v-if="attentionCount || groupAttentionOnly" type="button" class="btn btn-sm sm:btn-md gap-2" :class="groupAttentionOnly ? 'btn-error' : 'btn-ghost border border-error/40 text-error'" @click="groupAttentionOnly = !groupAttentionOnly">
        <i class="fa-solid fa-bell"></i> 需要关注 <span class="badge badge-xs">{{ attentionCount }}</span>
      </button>
    </div>
    <p class="text-xs text-adaptive-muted mb-4">把资源池里已添加的节点组合成一条订阅。按客户端复制 Clash、Base64 或 sing-box 链接，粘贴进去即可。「Clash」链接已固定为完整 Clash 订阅；若希望按客户端自动选格式，请复制「自动识别」。</p>

    <!-- 聚合组列表 -->
    <div ref="groupListRef" class="grid gap-3 sm:gap-4">
      <div v-for="g in visibleGroups" :key="g.id"
        class="card glass-panel hover:shadow-xl transition-all duration-300 group border border-transparent hover:border-accent/30"
        :class="{ 'just-saved': isHighlighted(g.id) }"
        :data-id="g.id">
        <div class="card-body p-3 sm:p-5">
          <div class="flex items-start gap-2 sm:gap-3">
            <!-- 拖拽手柄与上移下移 -->
            <div class="flex flex-col items-center gap-0.5 pt-0.5 flex-shrink-0">
              <div class="drag-handle hidden sm:block opacity-30 group-hover:opacity-100 transition-opacity cursor-grab" title="拖拽排序">
                <i class="fa-solid fa-grip-vertical text-adaptive-muted"></i>
              </div>
              <button type="button" class="btn btn-ghost btn-xs btn-square min-h-0 h-6 w-6" :disabled="!canMoveGroup(g, -1)" @click.stop="moveGroup(g, -1)" aria-label="上移这个聚合组" title="上移">
                <i class="fa-solid fa-chevron-up text-[10px]"></i>
              </button>
              <button type="button" class="btn btn-ghost btn-xs btn-square min-h-0 h-6 w-6" :disabled="!canMoveGroup(g, 1)" @click.stop="moveGroup(g, 1)" aria-label="下移这个聚合组" title="下移">
                <i class="fa-solid fa-chevron-down text-[10px]"></i>
              </button>
            </div>
            <!-- 图标 -->
            <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-accent/20 text-accent flex items-center justify-center flex-shrink-0">
              <i class="fa-solid fa-layer-group text-sm sm:text-base"></i>
            </div>
            <!-- 信息 -->
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="font-bold text-adaptive-white text-sm sm:text-base truncate max-w-[200px] sm:max-w-none">{{ g.name }}</h3>
                <span class="badge badge-accent badge-sm">
                  {{ groupCountLabel(g) }}
                </span>
                <span v-if="isPaused(g)" class="badge badge-warning badge-sm">已暂停</span>
                <span v-for="label in processBadges(g)" :key="label" class="badge badge-outline badge-sm">{{ label }}</span>
                <span v-if="groupTraffic(g)" class="badge badge-sm" :class="groupTrafficClass(g)">{{ groupTraffic(g) }}</span>
                <span v-if="g.access_count || lastAccessText(g)" class="badge badge-ghost badge-sm">
                  <i class="fa-solid fa-chart-simple mr-1"></i> {{ accessLabel(g) }}
                </span>
              </div>
              <!-- 订阅链接 -->
              <div class="mt-2 flex flex-wrap gap-1 sm:gap-2">
                <button type="button" @click="copyLink(g.token, 'clash')" class="btn btn-xs btn-outline btn-primary gap-1 tooltip" data-tip="完整 Clash 订阅，含策略组、规则和链式代理，已固定 format=clash" aria-label="复制 Clash 订阅链接">
                  <i class="fa-solid fa-copy"></i> Clash
                </button>
                <button type="button" @click="copyLink(g.token, 'base64')" class="btn btn-xs btn-outline btn-secondary gap-1 tooltip" data-tip="给 v2rayN 等用的节点列表，不含链式" aria-label="复制 Base64 订阅链接">
                  <i class="fa-solid fa-copy"></i> Base64
                </button>
                <button type="button" @click="copyLink(g.token, 'singbox')" class="btn btn-xs btn-outline btn-accent gap-1 tooltip" data-tip="sing-box 出站配置，不含链式" aria-label="复制 sing-box 订阅链接">
                  <i class="fa-solid fa-copy"></i> sing-box
                </button>
                <button type="button" @click="copyLink(g.token, 'list')" class="btn btn-xs btn-outline gap-1 tooltip" data-tip="只有节点的 Clash 列表，可给 proxy-provider 用，不含链式" aria-label="复制节点列表链接">
                  <i class="fa-solid fa-copy"></i> 节点列表
                </button>
                <button type="button" @click="copyLink(g.token, 'auto')" class="btn btn-xs btn-ghost gap-1 tooltip" data-tip="不带 format，由客户端自行识别格式" aria-label="复制自动识别订阅链接">
                  <i class="fa-solid fa-copy"></i> 自动识别
                </button>
              </div>
              <p v-if="isHighlighted(g.id)" class="text-xs text-accent mt-2 leading-relaxed">刚创建，把上面的订阅链接复制到客户端即可。</p>
              <p v-if="isPaused(g)" class="text-xs text-warning mt-2 leading-relaxed">已暂停。客户端暂时拉不到这条订阅，资源还留在面板里，随时可以恢复。</p>
              <p v-if="hasChain(g)" class="text-xs text-warning mt-2 leading-relaxed">这个聚合组启用了链式代理。请复制「Clash」订阅使用；Base64、sing-box 和节点列表仍是普通节点，不含链式。</p>
            </div>
            <!-- 操作按钮 -->
            <div class="flex gap-1 flex-shrink-0">
              <button type="button" @click="showGroupQr(g)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" data-tip="显示订阅二维码，或下载订阅文件" title="显示订阅二维码，或下载订阅文件" aria-label="显示订阅二维码或下载订阅文件">
                <i class="fa-solid fa-qrcode"></i>
              </button>
              <button type="button" @click="copyGroup(g)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" data-tip="复制成一个新的聚合组，订阅链接会重新生成" title="复制成一个新的聚合组，订阅链接会重新生成" aria-label="复制成新的聚合组">
                <i class="fa-solid fa-clone"></i>
              </button>
              <button type="button" @click="toggleGroupStatus(g)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" :data-tip="isPaused(g) ? '恢复这个聚合组的订阅' : '暂停后，客户端暂时拉不到这条订阅'" :title="isPaused(g) ? '恢复这个聚合组的订阅' : '暂停后，客户端暂时拉不到这条订阅'" :aria-label="isPaused(g) ? '恢复这个聚合组的订阅' : '暂停这个聚合组的订阅'">
                <i :class="isPaused(g) ? 'fa-solid fa-play' : 'fa-solid fa-pause'"></i>
              </button>
              <button type="button" @click="openEditGroup(g)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm tooltip" data-tip="编辑这个聚合组" title="编辑这个聚合组" aria-label="编辑这个聚合组">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" @click="deleteGroup(g.id)" class="btn btn-circle btn-ghost btn-xs sm:btn-sm text-error tooltip" data-tip="删除这个聚合组" title="删除这个聚合组" aria-label="删除这个聚合组">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 空状态 -->
    <dialog class="modal" :class="{ 'modal-open': qrModal.show }">
      <div class="modal-box glass-panel max-w-lg">
        <h3 class="font-bold text-lg text-adaptive-white mb-2">订阅二维码</h3>
        <p class="text-xs text-adaptive-muted mb-3">{{ qrModal.name }} · {{ qrFormatLabel }}</p>
        <div class="flex flex-wrap gap-1 mb-3">
          <button type="button" class="btn btn-xs" :class="qrModal.format === 'clash' ? 'btn-primary' : 'btn-outline'" @click="setQrFormat('clash')">Clash</button>
          <button type="button" class="btn btn-xs" :class="qrModal.format === 'base64' ? 'btn-secondary' : 'btn-outline'" @click="setQrFormat('base64')">Base64</button>
          <button type="button" class="btn btn-xs" :class="qrModal.format === 'singbox' ? 'btn-accent' : 'btn-outline'" @click="setQrFormat('singbox')">sing-box</button>
          <button type="button" class="btn btn-xs" :class="qrModal.format === 'list' ? 'btn-outline btn-active' : 'btn-outline'" @click="setQrFormat('list')">节点列表</button>
          <button type="button" class="btn btn-xs" :class="qrModal.format === 'auto' ? 'btn-ghost btn-active' : 'btn-ghost'" @click="setQrFormat('auto')">自动识别</button>
        </div>
        <div class="bg-white rounded-xl p-3 flex justify-center min-h-[220px] items-center">
          <img v-if="qrModal.dataUrl" :src="qrModal.dataUrl" alt="订阅二维码" class="w-52 h-52" />
          <span v-else class="loading loading-spinner loading-md text-primary"></span>
        </div>
        <p class="text-xs text-adaptive-muted mt-3">二维码在本机生成，不会发到外部网站。请只给自己的客户端扫描。Clash 二维码使用固定的 format=clash 链接。</p>
        <label class="sr-only" for="group-sub-url">订阅链接</label>
        <input id="group-sub-url" type="text" readonly class="input input-bordered input-sm w-full mt-3 font-mono text-xs" :value="qrModal.token ? currentSubUrl(qrModal.token, qrModal.format) : ''" @focus="$event.target.select()" />
        <div class="modal-action flex-wrap">
          <button type="button" class="btn btn-sm btn-outline" @click="copyQrLink">复制链接</button>
          <button type="button" class="btn btn-sm btn-outline" :disabled="downloading" @click="downloadQrFile">{{ downloading ? '下载中...' : '下载文件' }}</button>
          <button type="button" class="btn btn-ghost" @click="closeQr">关闭</button>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop" @click="closeQr"></form>
    </dialog>

    <div v-if="store.groups.length === 0" class="text-center py-16">
      <i class="fa-solid fa-object-ungroup text-6xl text-adaptive-muted opacity-30 mb-4"></i>
      <template v-if="store.resources.length">
        <p class="text-adaptive-muted text-lg">资源池里已有 {{ store.resources.length }} 份资源。用默认模板做成订阅，保存后就能复制链接给客户端。</p>
        <button type="button" class="btn btn-accent btn-sm mt-4" @click="startGroupFromResources(store.resources)">用已有资源做成订阅</button>
        <p class="text-xs text-adaptive-muted mt-3">也可以点上方「新建聚合组」，自己选模板再勾选。</p>
      </template>
      <p v-else class="text-adaptive-muted text-lg">还没有聚合组。请先到「资源池」添加节点或远程订阅，再回来组合成一条订阅链接。</p>
    </div>
    <div v-else-if="visibleGroups.length === 0" class="text-center py-12">
      <p class="text-adaptive-muted mb-3">没有符合条件的聚合组</p>
      <button type="button" class="btn btn-sm btn-ghost" @click="groupQuery = ''; groupAttentionOnly = false">清除筛选</button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useMainStore } from '../../stores/main.js'
import { authFetch, loadGroups } from '../../api/index.js'
import { revealGroups, startGroupFromResources } from '../../utils/helpers.js'
import { showToast, copyText } from '../../utils/helpers.js'
import { moveItem, processLabels, subscriptionLinks, subscriptionUrl, withProcess, mergeTrafficInfos, trafficSummary, trafficBadgeClass, formatSqliteUtc, canSwapVisible, swapVisibleNeighbors, groupNeedsAttention, groupCountLabel } from '../../utils/panel.js'
import { API } from '../../api/config.js'
import { defaultHeader, defaultRules } from '../../api/config.js'

const store = useMainStore()
const groupListRef = ref(null)
const groupQuery = ref('')
const groupAttentionOnly = ref(false)
const downloading = ref(false)
const qrModal = ref({ show: false, name: '', token: '', format: 'clash', dataUrl: '' })
const qrFormatLabel = computed(() => ({ clash: 'Clash 订阅', base64: 'Base64 订阅', singbox: 'sing-box 订阅', list: '节点列表', auto: '自动识别' }[qrModal.value.format] || 'Clash 订阅'))
const attentionCount = computed(() => store.groups.filter(group => groupNeedsAttention(group, store.resources)).length)
const visibleGroups = computed(() => {
  const needle = groupQuery.value.trim().toLowerCase()
  return store.groups.filter(group => {
    if (groupAttentionOnly.value && !groupNeedsAttention(group, store.resources)) return false
    if (needle && !String(group.name || '').toLowerCase().includes(needle)) return false
    return true
  })
})

function isHighlighted(id) {
  return store.highlightedGroupIds.includes(String(id))
}

function hasChain(group) {
  return (group.config || []).some(item => item?.dialerProxy?.enabled)
}

function openAddGroup() {
  store.groupForm = {
    id: null, name: '',
    config: [],
    clash_config: withProcess({ mode: 'generate', header: '', groups: [], rules: '', resources: [], raw_yaml: '' })
  }
  store.groupModal.isEdit = false
  store.groupModal.fromDraft = false
  store.groupModal.tab = 'base'
  store.templateModal.show = true
}

function openEditGroup(g) {
  store.groupForm = {
    id: g.id, name: g.name,
    config: JSON.parse(JSON.stringify(g.config || [])),
    clash_config: withProcess(JSON.parse(JSON.stringify(g.clash_config || { mode: 'generate', header: '', groups: [], rules: '', resources: [], raw_yaml: '' })))
  }
  store.groupModal.isEdit = true
  store.groupModal.fromDraft = false
  store.groupModal.tab = store.groupForm.clash_config.mode === 'raw' ? 'raw' : 'base'
  store.groupModal.show = true
}

function clashConfigOf(group) {
  try {
    return typeof group.clash_config === 'string' ? JSON.parse(group.clash_config) : (group.clash_config || {})
  } catch { return {} }
}

function processBadges(group) {
  return processLabels(clashConfigOf(group).process)
}

function isPaused(group) {
  return Number(group.status) === 0
}

function groupTrafficInfo(group) {
  const ids = new Set((group.config || []).map(item => String(item.subId)))
  const infos = store.resources.filter(item => ids.has(String(item.id))).map(item => item.info)
  return mergeTrafficInfos(infos)
}

function groupTraffic(group) {
  return trafficSummary(groupTrafficInfo(group))
}

function groupTrafficClass(group) {
  return trafficBadgeClass(groupTrafficInfo(group))
}

function lastAccessText(group) {
  return formatSqliteUtc(group.last_accessed)
}

function accessLabel(group) {
  const count = Number(group.access_count) || 0
  const when = lastAccessText(group)
  if (count && when) return `${count}次 · 最近 ${when}`
  if (count) return `${count}次`
  return when ? `最近 ${when}` : ''
}

function visibleGroupIds() {
  return visibleGroups.value.map(item => item.id)
}

function canMoveGroup(group, direction) {
  return canSwapVisible(visibleGroupIds(), group.id, direction)
}

async function moveGroup(group, direction) {
  const next = swapVisibleNeighbors(store.groups, visibleGroupIds(), group.id, direction)
  if (next.map(item => item.id).join() === store.groups.map(item => item.id).join()) return
  const previous = store.groups
  store.groups = next
  try {
    const res = await authFetch(`${API}/groups/reorder`, { method: 'POST', body: { order: next.map(item => item.id) } })
    if (!res.success) {
      store.groups = previous
      showToast(res.error || '排序保存失败', 'error')
    }
  } catch {
    store.groups = previous
    showToast('排序保存失败', 'error')
  }
}

function currentSubUrl(token, format) {
  return subscriptionUrl(subscriptionLinks(window.location.origin, token), format)
}

async function renderQr(token, format) {
  const { default: QRCode } = await import('qrcode')
  return QRCode.toDataURL(currentSubUrl(token, format), { width: 420, margin: 1, errorCorrectionLevel: 'M' })
}

async function showGroupQr(group, format = 'clash') {
  const nextFormat = format || 'clash'
  qrModal.value = { show: true, name: group.name, token: group.token, format: nextFormat, dataUrl: '' }
  try {
    qrModal.value.dataUrl = await renderQr(group.token, nextFormat)
  } catch {
    showToast('二维码生成失败', 'error')
    qrModal.value.show = false
  }
}

async function setQrFormat(format) {
  qrModal.value.format = format
  qrModal.value.dataUrl = ''
  try {
    qrModal.value.dataUrl = await renderQr(qrModal.value.token, format)
  } catch {
    showToast('二维码生成失败', 'error')
  }
}

function closeQr() {
  qrModal.value = { show: false, name: '', token: '', format: 'clash', dataUrl: '' }
}

async function copyGroup(group) {
  try {
    const res = await authFetch(`${API}/groups`, {
      method: 'POST',
      body: {
        name: `${group.name || '未命名聚合'} 副本`,
        config: group.config || [],
        clash_config: withProcess(clashConfigOf(group))
      }
    })
    if (!res.success) {
      showToast(res.error || '复制失败', 'error')
      return
    }
    await loadGroups()
    if (res.id) revealGroups([res.id])
    showToast('已复制为新的聚合组，订阅链接已重新生成')
  } catch {
    showToast('复制失败', 'error')
  }
}

async function toggleGroupStatus(group) {
  const next = isPaused(group) ? 1 : 0
  try {
    const res = await authFetch(`${API}/groups/${group.id}`, { method: 'PUT', body: { status: next } })
    if (!res.success) {
      showToast(res.error || '操作失败', 'error')
      return
    }
    group.status = next
    showToast(next === 0 ? '已暂停，客户端暂时拉不到这条订阅' : '已恢复订阅')
    await loadGroups()
  } catch {
    showToast('操作失败', 'error')
  }
}

async function copyLink(token, format) {
  const url = currentSubUrl(token, format)
  const ok = await copyText(url)
  if (!ok) {
    const group = store.groups.find(item => item.token === token)
    if (group) await showGroupQr(group, format)
  }
}

async function copyQrLink() {
  if (!qrModal.value.token) return
  await copyText(currentSubUrl(qrModal.value.token, qrModal.value.format))
}

function downloadExtension(format, contentType = '') {
  if (format === 'base64') return 'txt'
  if (format === 'singbox') return 'json'
  if (format === 'auto') {
    const type = String(contentType || '').toLowerCase()
    if (type.includes('json')) return 'json'
    if (type.includes('text/plain')) return 'txt'
    return 'yaml'
  }
  return 'yaml'
}

async function downloadQrFile() {
  if (!qrModal.value.token || downloading.value) return
  downloading.value = true
  try {
    const format = qrModal.value.format || 'clash'
    const url = currentSubUrl(qrModal.value.token, format)
    const res = await fetch(url)
    if (!res.ok) {
      showToast(res.status === 404 ? '订阅不存在或已暂停' : '下载失败', 'error')
      return
    }
    const blob = await res.blob()
    const name = `${qrModal.value.name || 'BiaoSUB'}.${downloadExtension(format, res.headers.get('Content-Type'))}`
    const href = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = href
    link.download = name
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(href)
    showToast('订阅文件已开始下载')
  } catch {
    showToast('下载失败', 'error')
  } finally {
    downloading.value = false
  }
}

async function deleteGroup(id) {
  if (!confirm('确定删除这个聚合组？删除后，这条订阅链接也会失效。')) return
  try {
    const res = await authFetch(`${API}/groups/${id}`, { method: 'DELETE' })
    if (!res.success) { showToast(res.error || '删除失败', 'error'); return }
    store.groups = store.groups.filter(item => String(item.id) !== String(id))
    showToast('已删除')
    await loadGroups()
  } catch (e) { showToast('删除失败', 'error') }
}

// Sortable
let sortableInstance = null
async function initSortable() {
  if (sortableInstance) {
    sortableInstance.destroy()
    sortableInstance = null
  }
  if (!groupListRef.value || groupQuery.value.trim() || groupAttentionOnly.value) return
  try {
    const { default: Sortable } = await import('sortablejs')
    sortableInstance = new Sortable(groupListRef.value, {
      handle: '.drag-handle',
      animation: 150,
      ghostClass: 'sortable-ghost',
      dragClass: 'sortable-drag',
      onEnd: async (evt) => {
        if (groupQuery.value.trim() || groupAttentionOnly.value) return
        if (evt.oldIndex == null || evt.newIndex == null || evt.oldIndex === evt.newIndex) return
        const previous = store.groups.slice()
        const next = moveItem(store.groups, evt.oldIndex, evt.newIndex)
        store.groups = next
        try {
          const res = await authFetch(`${API}/groups/reorder`, {
            method: 'POST',
            body: { order: next.map(item => item.id) }
          })
          if (!res.success) {
            store.groups = previous
            showToast(res.error || '排序保存失败', 'error')
          }
        } catch (e) {
          store.groups = previous
          showToast('排序保存失败', 'error')
        }
        await nextTick()
        initSortable()
      }
    })
  } catch (e) { console.error('Sortable init failed:', e) }
}

async function scrollToHighlighted() {
  const id = store.highlightedGroupIds[0]
  if (!id || !groupListRef.value) return
  await nextTick()
  const el = groupListRef.value.querySelector(`[data-id="${id}"]`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

onMounted(() => { nextTick(initSortable) })
watch(() => store.groups.length, () => { nextTick(initSortable) })
watch(groupQuery, () => { nextTick(initSortable) })
watch(groupAttentionOnly, () => { nextTick(initSortable) })
watch(() => store.highlightedGroupIds.slice(), () => { scrollToHighlighted() })
</script>
