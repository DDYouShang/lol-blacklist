/**
 * 聊天框内的本地提示行。
 *
 * 在自己的聊天输入框上方短暂显示，队友和对手看不到。
 */

import { h } from '../dom.js'

const LINE_CLASS = 'pgbl-chat-line'
const TAG_TEXT = '黑名单'
const DISPLAY_MS = 5_000

let lastShownText = null
let hideTimer = null

function findChatInput() {
  const nodes = document.querySelectorAll('textarea')
  for (const el of nodes) {
    const rect = el.getBoundingClientRect()
    if (rect.width < 40 || rect.height < 8) continue
    // 排除插件自己的输入框
    if (el.closest && el.closest('#pgbl-root')) continue
    return el
  }
  return null
}

function buildLine(text) {
  return h(
    'div',
    { class: `${LINE_CLASS} ${LINE_CLASS}--float`, attrs: { 'data-pgbl-chat': '1' } },
    h('span', { class: 'pgbl-chat-line__tag', text: TAG_TEXT }),
    h('span', { class: 'pgbl-chat-line__text', text }),
  )
}

/**
 * 在聊天输入框上方短暂显示一行本地提示。
 * @param {string} text
 * @returns {boolean} 当前提示是否显示
 */
export function showChatLine(text) {
  // 页面扫描会反复传入相同内容，提示到期后只显示有变化的内容。
  const changed = text !== lastShownText
  if (!changed && hideTimer === null) return false

  const input = findChatInput()
  if (!input) return false

  const rect = input.getBoundingClientRect()
  if (!rect.width || !rect.height) return false

  let line = document.querySelector(`.${LINE_CLASS}`)
  if (!line) {
    line = buildLine(text)
    document.documentElement.appendChild(line)
  } else if (changed) {
    const textEl = line.querySelector('.pgbl-chat-line__text')
    if (textEl) textEl.textContent = text
  }

  line.style.left = `${Math.round(rect.left)}px`
  line.style.width = `${Math.round(rect.width)}px`
  line.style.bottom = `${Math.round(window.innerHeight - rect.top + 6)}px`

  if (changed) {
    lastShownText = text
    clearTimeout(hideTimer)
    hideTimer = setTimeout(removeChatLine, DISPLAY_MS)
  }
  return true
}

function removeChatLine() {
  clearTimeout(hideTimer)
  hideTimer = null
  for (const line of document.querySelectorAll(`.${LINE_CLASS}`)) line.remove()
}

export function hideChatLine() {
  removeChatLine()
  lastShownText = null
}
