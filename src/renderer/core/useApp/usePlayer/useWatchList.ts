import { onBeforeUnmount } from '@common/utils/vueTools'

import { playInfo, playMusicInfo, removalCurrentMusicDeleted } from '@renderer/store/player/state'
import { setPlayMusicInfo, updatePlayIndex } from '@renderer/store/player/action'
import { throttle } from '@common/utils'
import { playNext, stop } from '@renderer/core/player'

const changedListIds = new Set<string | null>()

export default () => {
  const throttleListChange = throttle(() => {
    // 删除操作已明确记录“当前歌被删”时，绕过 isSkip，避免偶发的列表事件Id不匹配导致不切歌
    const currentMusicDeleted = removalCurrentMusicDeleted.value
    removalCurrentMusicDeleted.value = false
    const isSkip = !currentMusicDeleted && playMusicInfo.listId && !changedListIds.has(playInfo.playerListId) && !changedListIds.has(playMusicInfo.listId)
    changedListIds.clear()
    if (isSkip) return

    const { playIndex } = updatePlayIndex()
    if (playIndex < 0 || currentMusicDeleted) { // 歌曲被移除
      if (window.lx.isPlayedStop) {
        stop()
        setTimeout(() => {
          setPlayMusicInfo(null, null)
        })
      } else if (!playMusicInfo.isTempPlay) {
        console.log('current music removed')
        void playNext(true)
      }
    }
  })

  const handleListChange = (listIds: string[]) => {
    for (const id of listIds) {
      changedListIds.add(id)
    }
    throttleListChange()
  }

  const handleDownloadListChange = () => {
    handleListChange(['download'])
  }

  window.app_event.on('myListUpdate', handleListChange)
  window.app_event.on('downloadListUpdate', handleDownloadListChange)

  onBeforeUnmount(() => {
    window.app_event.off('myListUpdate', handleListChange)
    window.app_event.off('downloadListUpdate', handleDownloadListChange)
  })
}
