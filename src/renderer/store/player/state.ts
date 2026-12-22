import { reactive, shallowReactive, ref } from '@common/utils/vueTools'

export interface PlayerMusicInfo {
  id: string | null
  pic: string | null
  lrc: string | null
  tlrc: string | null
  rlrc: string | null
  lxlrc: string | null
  rawlrc: string | null
  // url: string | null
  name: string
  singer: string
  album: string
}

export const musicInfo = window.lxData.musicInfo = reactive<PlayerMusicInfo>({
  id: null,
  pic: null,
  lrc: null,
  tlrc: null,
  rlrc: null,
  lxlrc: null,
  rawlrc: null,
  // url: null,
  name: '',
  singer: '',
  album: '',
})

export const isPlay = ref(false)

export const status = window.lxData.status = ref('')

export const statusText = ref('')

export const isShowPlayerDetail = ref(false)

export const isShowPlayComment = ref(false)

export const isShowLrcSelectContent = ref(false)

export const playMusicInfo = shallowReactive<{
  /**
   * 当前播放歌曲的列表 id
   */
  musicInfo: LX.Player.PlayMusicInfo['musicInfo'] | null
  /**
   * 当前播放歌曲的列表 id
   */
  listId: LX.Player.PlayMusicInfo['listId'] | null
  /**
   * 是否属于 “稍后播放”
   */
  isTempPlay: boolean
}>({
  listId: null,
  musicInfo: null,
  isTempPlay: false,
})
export const playInfo = shallowReactive<LX.Player.PlayInfo>({
  playIndex: -1,
  playerListId: null,
  playerPlayIndex: -1,
})


export const playedList = window.lxData.playedList = shallowReactive<LX.Player.PlayMusicInfo[]>([])

export const tempPlayList = shallowReactive<LX.Player.PlayMusicInfo[]>([])

/**
 * 删除当前播放歌曲前记录的接续播放目标歌曲 id。
 * 在列表数据更新前写入，在 getPlayIndex 检测到当前歌被删时消费。
 * - undefined：本次删除无需修正（无记录 / 当前歌未被删 / 非播放队列）
 * - null：当前歌之后没有保留歌曲，回绕到列表第一首
 * - string：当前歌之后第一首未被删除的歌曲 id
 */
export const removalNextMusicId: { value: string | null | undefined } = { value: undefined }

/**
 * 删除操作是否删掉了当前正在播放的歌曲。
 * 由 list_music_remove 在更新列表前写入，供 useWatchList 跳过 isSkip 判断、
 * 强制走一次“当前歌被移除”的处理，避免偶发的 myListUpdate 事件未命中导致不切歌。
 */
export const removalCurrentMusicDeleted: { value: boolean } = { value: false }

window.lxData.playInfo = playInfo
window.lxData.playMusicInfo = playMusicInfo
