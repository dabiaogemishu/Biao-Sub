import { defaultProcess, normalizeProcess, processIsActive, processLabels, PROTOCOL_OPTIONS, typeLabel } from '../../functions/_lib/output/process.js'
import { hasTrafficInfo, mergeTrafficInfos, readTrafficInfo, trafficAlert, trafficBadgeClass, trafficSummary } from '../../functions/_lib/subscribe/traffic.js'
import { joinSubscriptionText } from '../../functions/_lib/subscribe/store.js'
import { defaultHeader, defaultRules } from '../api/config.js'

export { defaultProcess, normalizeProcess, processIsActive, processLabels, PROTOCOL_OPTIONS, typeLabel, joinSubscriptionText, hasTrafficInfo, mergeTrafficInfos, readTrafficInfo, trafficAlert, trafficBadgeClass, trafficSummary }

export function failureText(data, status, fallback = '请求失败') {
    const message = data && typeof data.error === 'string' ? data.error.trim() : ''
    if (message) return message
    if (status) return `请求失败（HTTP ${status}）`
    return fallback
}

export function subscriptionLinks(origin, token) {
    const base = `${String(origin || '').replace(/\/$/, '')}/api/g/${token}`
    return {
        auto: base,
        clash: `${base}?format=clash`,
        base64: `${base}?format=base64`,
        singbox: `${base}?format=singbox`,
        list: `${base}?format=list`
    }
}

export function subscriptionUrl(links, format) {
    if (format === 'auto') return links.auto
    if (format === 'base64') return links.base64
    if (format === 'singbox') return links.singbox
    if (format === 'list') return links.list
    return links.clash
}

export const SUBSCRIPTION_FORMATS = [
    { id: 'clash', label: 'Clash' },
    { id: 'base64', label: 'Base64' },
    { id: 'singbox', label: 'sing-box' },
    { id: 'list', label: '节点列表' },
    { id: 'auto', label: '自动识别' }
]

export function moveItem(list, oldIndex, newIndex) {
    const next = Array.isArray(list) ? list.slice() : []
    if (oldIndex == null || newIndex == null || oldIndex === newIndex) return next
    if (oldIndex < 0 || newIndex < 0 || oldIndex >= next.length || newIndex >= next.length) return next
    const [item] = next.splice(oldIndex, 1)
    next.splice(newIndex, 0, item)
    return next
}

export function canSwapVisible(visibleIds, id, direction) {
    const vis = (Array.isArray(visibleIds) ? visibleIds : []).map(value => String(value))
    const from = vis.indexOf(String(id))
    const to = from + Number(direction)
    return from >= 0 && to >= 0 && to < vis.length
}

// Swap one visible item with its visible neighbor, keeping hidden rows in place.
export function swapVisibleNeighbors(list, visibleIds, id, direction) {
    const rows = Array.isArray(list) ? list.slice() : []
    const vis = (Array.isArray(visibleIds) ? visibleIds : []).map(value => String(value))
    const from = vis.indexOf(String(id))
    const to = from + Number(direction)
    if (from < 0 || to < 0 || to >= vis.length) return rows
    const a = vis[from]
    const b = vis[to]
    const rowOf = (key) => rows.find(item => String(item.id) === key)
    const left = rowOf(a)
    const right = rowOf(b)
    if (!left || !right) return rows
    return rows.map(item => {
        const sid = String(item.id)
        if (sid === a) return right
        if (sid === b) return left
        return item
    })
}

// 刚写入的行可能还没出现在紧接着的列表请求里。按 id 补回，并沿用列表的 sort_order、id 顺序。
export function mergeSavedResources(current, saved) {
    const rows = (Array.isArray(saved) ? saved : []).filter(row => row && row.id != null && row.id !== '')
    const list = Array.isArray(current) ? current.map(row => ({ ...row })) : []
    if (!rows.length) return list
    const byId = new Map(rows.map(row => [String(row.id), row]))
    const seen = new Set(list.map(row => String(row.id)))
    for (let index = 0; index < list.length; index++) {
        const next = byId.get(String(list[index].id))
        if (next) list[index] = { ...list[index], ...next }
    }
    const missing = rows.filter(row => !seen.has(String(row.id)))
    for (const row of missing) {
        const order = Number(row.sort_order ?? 0)
        const id = Number(row.id)
        const index = list.findIndex(item => {
            const itemOrder = Number(item.sort_order ?? 0)
            if (itemOrder !== order) return itemOrder > order
            return Number(item.id) < id
        })
        if (index === -1) list.push(row)
        else list.splice(index, 0, row)
    }
    return list
}

export function patchNodeCount(resources, id, count) {
    const row = (resources || []).find(item => String(item.id) === String(id))
    if (!row) return false
    let info = row.info
    if (typeof info === 'string') {
        try { info = JSON.parse(info) } catch { info = {} }
    }
    row.info = { ...(info && typeof info === 'object' ? info : {}), nodeCount: count }
    return true
}

export function importPreviewState(nodes, error) {
    const list = Array.isArray(nodes) ? nodes : []
    const types = {}
    for (const node of list) {
        const key = node?.type || node?.protocol || 'other'
        types[key] = (types[key] || 0) + 1
    }
    return {
        count: list.length,
        all: list,
        types,
        error: list.length ? '' : (error || '没有识别出节点')
    }
}

export function resourceNodeCount(resource) {
    const info = resource?.info
    const raw = info && typeof info === 'object' ? info.nodeCount : undefined
    const count = Number(raw)
    return Number.isFinite(count) && count > 0 ? count : 0
}

export function withProcess(clashConfig = {}) {
    const next = clashConfig && typeof clashConfig === 'object' ? { ...clashConfig } : {}
    next.process = normalizeProcess(next.process)
    if (next.autoRegionGroups == null) next.autoRegionGroups = false
    if (next.updateInterval == null) next.updateInterval = 24
    if (next.refreshOnFetch == null) next.refreshOnFetch = true
    return next
}

export function formatLocalTime(value) {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    const pad = (n) => String(n).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// SQLite datetime('now') is UTC without a zone suffix. Treat that form as UTC.
export function formatSqliteUtc(value) {
    const text = String(value || '').trim()
    if (!text) return ''
    if (/[zZ]$/.test(text) || /[+-]\d{2}:\d{2}$/.test(text)) return formatLocalTime(text)
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(text)) {
        return formatLocalTime(`${text.replace(' ', 'T')}Z`)
    }
    return formatLocalTime(text)
}

export function refreshStatusText(info) {
    const current = readTrafficInfo(info)
    if (!current.lastRefreshedAt) return ''
    const time = formatLocalTime(current.lastRefreshedAt)
    if (current.lastRefreshOk === false) {
        const reason = current.lastRefreshError ? `：${current.lastRefreshError}` : ''
        return time ? `${time} 刷新失败${reason}` : `上次刷新失败${reason}`
    }
    return time ? `${time} 已更新` : ''
}

export function resourceNeedsAttention(resource, now = Date.now()) {
    const info = resource?.info
    if (info && info.lastRefreshOk === false) return true
    const level = trafficAlert(info, now).level
    return level === 'danger' || level === 'warning'
}

export function groupMemberResources(group, resources) {
    const ids = new Set((Array.isArray(group?.config) ? group.config : []).map(item => String(item?.subId)))
    return (Array.isArray(resources) ? resources : []).filter(item => ids.has(String(item.id)))
}

export function groupNeedsAttention(group, resources, now = Date.now()) {
    const members = groupMemberResources(group, resources)
    if (members.some(item => resourceNeedsAttention(item, now))) return true
    const merged = mergeTrafficInfos(members.map(item => item.info))
    if (!merged) return false
    const level = trafficAlert(merged, now).level
    return level === 'danger' || level === 'warning'
}

export function nextResourceView(filter, query, saved, now = Date.now()) {
    const rows = (Array.isArray(saved) ? saved : []).filter(row => row && (row.id != null || row.type || row.name))
    const currentFilter = filter || 'all'
    const currentQuery = String(query || '')
    const needle = currentQuery.trim().toLowerCase()
    let nextFilter = currentFilter
    if (rows.length) {
        const types = [...new Set(rows.map(row => row.type).filter(Boolean))]
        if (currentFilter === 'attention') {
            if (!rows.some(row => resourceNeedsAttention(row, now))) {
                nextFilter = types.length === 1 ? types[0] : 'all'
            }
        } else if (currentFilter !== 'all' && rows.some(row => row.type && row.type !== currentFilter)) {
            nextFilter = types.length === 1 ? types[0] : 'all'
        }
    }
    let nextQuery = currentQuery
    if (needle && rows.some(row => !String(row.name || '').toLowerCase().includes(needle))) {
        nextQuery = ''
    }
    return { filter: nextFilter, query: nextQuery }
}


export function groupsUsingResource(resourceId, groups) {
    const id = String(resourceId)
    return (Array.isArray(groups) ? groups : []).filter(group =>
        (Array.isArray(group?.config) ? group.config : []).some(item => String(item?.subId) === id)
    )
}

export function resourceUsageLabel(resourceId, groups) {
    const used = groupsUsingResource(resourceId, groups)
    if (!used.length) return ''
    if (used.length === 1) return `用于「${used[0].name || '未命名聚合'}」`
    return `用于 ${used.length} 个聚合组`
}

export function resourceUsageTitle(resourceId, groups) {
    return groupsUsingResource(resourceId, groups).map(group => group.name || '未命名聚合').join('、')
}

export function resourceDeleteConfirmText(resourceIds, groups) {
    const ids = [...new Set((Array.isArray(resourceIds) ? resourceIds : [resourceIds]).map(value => String(value)).filter(id => id && id !== 'undefined' && id !== 'null'))]
    const names = []
    const seen = new Set()
    for (const id of ids) {
        for (const group of groupsUsingResource(id, groups)) {
            const key = String(group.id ?? group.name)
            if (seen.has(key)) continue
            seen.add(key)
            names.push(group.name || '未命名聚合')
        }
    }
    const target = ids.length > 1 ? `选中的 ${ids.length} 个资源` : '这个资源'
    if (!names.length) return `确定删除${target}？没有聚合组正在使用${ids.length > 1 ? '它们' : '它'}。`
    const listed = names.length <= 3
        ? names.map(name => `「${name}」`).join('、')
        : `${names.slice(0, 3).map(name => `「${name}」`).join('、')} 等 ${names.length} 个聚合组`
    return `确定删除${target}？会从${listed}中同时移除。`
}

export function groupCountLabel(group) {
    const resources = Array.isArray(group?.config) ? group.config.length : 0
    const mode = typeof group?.clash_config === 'string' ? (() => { try { return JSON.parse(group.clash_config)?.mode } catch { return '' } })() : group?.clash_config?.mode
    const raw = mode === 'raw'
    const hasCount = group?.output_node_count != null && group?.output_node_count !== '' && Number.isFinite(Number(group.output_node_count))
    const count = hasCount ? Number(group.output_node_count) : null
    if (raw) return hasCount ? `托管 YAML · ${count}个节点` : '托管 YAML'
    if (hasCount) return resources ? `${count}个节点 · ${resources}个资源` : `${count}个节点`
    return `${resources}个资源`
}


export function sameId(a, b) {
    if (a == null || b == null || a === '' || b === '') return false
    return String(a) === String(b)
}

export function uniqueGroupName(desired, groups) {
    const base = String(desired || '').trim() || '未命名聚合'
    const taken = new Set((Array.isArray(groups) ? groups : []).map(group => String(group?.name || '')))
    if (!taken.has(base)) return base
    let index = 2
    while (taken.has(`${base} ${index}`)) index += 1
    return `${base} ${index}`
}

export function defaultClashTemplate() {
    return withProcess({
        mode: 'generate',
        header: defaultHeader,
        groups: [{ name: 'Proxy', type: 'select', proxies: [], useAllProxies: true }],
        rules: defaultRules,
        resources: [],
        raw_yaml: ''
    })
}

export function draftGroupFromResources(resources, existingGroups) {
    const rows = (Array.isArray(resources) ? resources : []).filter(item => item && item.id != null && item.id !== '')
    const desired = rows.length === 1 ? (rows[0].name || '未命名聚合') : '我的订阅'
    return {
        id: null,
        name: uniqueGroupName(desired, existingGroups),
        config: rows.map(item => ({ subId: item.id, name: item.name })),
        clash_config: defaultClashTemplate()
    }
}

export const EMPTY_GROUP_NO_RESOURCES = '还没有勾选资源，保存后这条订阅里会是空的。确定继续吗？'
export const EMPTY_GROUP_ZERO_NODES = '按当前勾选和处理规则，这条订阅里将没有节点。确定仍要保存吗？'


export function issueMessage(issue) {
    if (issue == null) return ''
    if (typeof issue === 'string') return issue.trim()
    if (typeof issue.message === 'string') return issue.message.trim()
    return ''
}

export function previewIssuesText(errors, limit = 3) {
    const messages = (Array.isArray(errors) ? errors : []).map(issueMessage).filter(Boolean)
    if (!messages.length) return ''
    const cap = Number.isInteger(limit) && limit > 0 ? limit : 3
    const shown = messages.slice(0, cap)
    const extra = messages.length - shown.length
    const text = shown.join('；')
    return extra > 0 ? `${text}（还有 ${extra} 条）` : text
}
