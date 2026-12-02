import { sameEncounterPlayer } from '../encounters.js'
import { completeRiotIdOf } from '../matcher.js'
import { playerRef } from '../model.js'

export const LOBBY_PATH = '/lol-lobby/v2/lobby'
export const QUEUE_PHASES = new Set(['Lobby', 'Matchmaking', 'ReadyCheck'])
const LOBBY_TIMEOUT = 2000
const MATCH_RETRY_DELAY = 5000

function samePartyMember(player, member) {
  if (!player || !member) return false
  const left = player.puuid && !/[1-9a-z]/i.test(player.puuid) ? { ...player, puuid: '' } : player
  const right = member.puuid && !/[1-9a-z]/i.test(member.puuid) ? { ...member, puuid: '' } : member
  if (sameEncounterPlayer(left, right)) return true
  if (left.puuid && right.puuid) return false
  const riotId = completeRiotIdOf(player)
  return !!riotId && riotId === completeRiotIdOf(member)
}

export function createPartyTracker({ lcu, getSelf }) {
  let members = null
  let localMember = null
  let partyId = ''
  let membersReady = null
  let matchGameId = 0
  let matchMembers = []
  let pending = null
  let retryAfter = 0

  function capture(lobby, { preserveParty = false } = {}) {
    if (!Array.isArray(lobby?.members) || !lobby.members.length) return
    // 自定义房间的 members 包括全体参赛者，不能当作预组队名单。
    const isCustom = lobby.gameConfig?.isCustom === true
    const nextPartyId = lobby.partyId || ''
    const nextMembers = isCustom ? [] : lobby.members
      .filter(Boolean)
      .map((member) => playerRef({
        ...member,
        puuid: /[1-9a-z]/i.test(member.puuid || '') ? member.puuid : '',
        gameName: member.gameName || member.riotIdGameName,
        tagLine: member.tagLine || member.riotIdTagLine,
        legacyName: member.riotId || member.summonerName || member.displayName,
      }))
      .filter((member) => member.puuid || member.summonerId > 0 || completeRiotIdOf(member))
    // 排队过程中，同一房间短暂只返回本人时保留上一次完整名单。
    if (preserveParty && !isCustom && members?.length > 1 && nextMembers.length <= 1 &&
      (!partyId || !nextPartyId || partyId === nextPartyId)) return membersReady
    members = nextMembers
    partyId = nextPartyId
    localMember = playerRef(lobby.localMember || {})
    membersReady = lcu.enrichPlayers?.(members)?.catch(() => {}) ?? null
    // 推送比已经发出的读取更新，避免迟到的响应覆盖名单。
    pending = null
    return membersReady
  }

  function refresh(options) {
    if (pending) return pending
    const request = lcu.request(LOBBY_PATH, { timeout: LOBBY_TIMEOUT, cache: 'no-store' })
      .then((lobby) => {
        if (pending === request) return capture(lobby, options)
      })
      .catch(() => {
        // 匹配成功后大厅可能暂时不可读，保留排队时已经拿到的名单。
      })
      .finally(() => {
        if (pending === request) pending = null
      })
    pending = request
    return request
  }

  return {
    capture,
    refresh,
    prepareMatch({ retry = false } = {}) {
      if (pending) return pending
      if (members?.length > 1 || (!retry && Date.now() < retryAfter)) return membersReady
      retryAfter = Date.now() + MATCH_RETRY_DELAY
      return refresh({ preserveParty: true })
    },
    captureMatch({ gameId, players, hasPremadeGroups }, self = getSelf()) {
      if (!gameId || !hasPremadeGroups) return
      if (gameId !== matchGameId) {
        matchGameId = gameId
        matchMembers = []
      }

      const own = players.find((player) => samePartyMember(player, self) || samePartyMember(player, localMember))
      if (!own?.teamId || !(own.teamParticipantId > 0)) return
      for (const player of players) {
        if (player === own || player.teamId !== own.teamId || player.teamParticipantId !== own.teamParticipantId) continue
        if (!matchMembers.some((member) => samePartyMember(player, member))) matchMembers.push(player)
      }
    },
    has(player) {
      if (samePartyMember(player, localMember) || samePartyMember(player, getSelf())) return false
      return !!members?.some((member) => samePartyMember(player, member)) ||
        matchMembers.some((member) => samePartyMember(player, member))
    },
    reset() {
      members = null
      localMember = null
      partyId = ''
      membersReady = null
      matchGameId = 0
      matchMembers = []
      pending = null
      retryAfter = 0
    },
  }
}
