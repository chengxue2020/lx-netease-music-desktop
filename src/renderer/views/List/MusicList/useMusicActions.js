import { onBeforeUnmount } from '@common/utils/vueTools'
import { useRouter } from '@common/utils/vueRouter'
import musicSdk from '@renderer/utils/musicSdk'
import { openUrl, clipboardWriteText } from '@common/utils/electron'
import { dialog } from '@renderer/plugins/Dialog'
import { useI18n } from '@renderer/plugins/i18n'
import { removeListMusics } from '@renderer/store/list/action'
import { appSetting } from '@renderer/store/setting'
import { formatMusicName, toOldMusicInfo } from '@renderer/utils/index'
import { addDislikeInfo, hasDislike } from '@renderer/core/dislikeList'
import { playNext } from '@renderer/core/player'
import { getList } from '@renderer/store/player/action'
import { playInfo, playMusicInfo, removalNextHandled } from '@renderer/store/player/state'
import { isMusicDownloaded, refreshDownloadedIndex } from '@renderer/store/download/downloadedIndex'
import { showToast } from '@renderer/utils/showToast'


export default ({ props, list, selectedList, removeAllSelect }) => {
  const router = useRouter()
  const t = useI18n()

  /**
   * 计算删除当前播放歌曲后应接续播放的歌曲 id。
   * 基于「删除前」的播放队列快照，取当前歌之后第一首未被删除的歌曲；
   * 若后面全被删，则回绕到队列第一首未被删除的歌曲。
   * - undefined：当前歌未被删 / 临时播放 / 不在播放队列，无需续播
   * - null：队列里已无剩余歌曲（交由 playNext 停止）
   * - string：接续目标歌曲 id
   */
  const getRemovalNextId = (listId, ids) => {
    const currentMusic = playMusicInfo.musicInfo
    if (!currentMusic || playMusicInfo.isTempPlay) return undefined
    if (!ids.includes(currentMusic.id)) return undefined
    // 删除的列表必须是当前播放队列或当前歌所属列表，否则不影响播放
    if (listId != playInfo.playerListId && listId != playMusicInfo.listId) return undefined

    const queue = getList(playInfo.playerListId)
    const currentIndex = queue.findIndex(m => m.id == currentMusic.id)
    if (currentIndex < 0) return undefined

    for (let i = currentIndex + 1; i < queue.length; i++) {
      if (!ids.includes(queue[i].id)) return queue[i].id
    }
    for (let i = 0; i < currentIndex; i++) {
      if (!ids.includes(queue[i].id)) return queue[i].id
    }
    return null
  }

  /**
   * 从列表删除歌曲：如果删掉了当前正在播放的歌曲，直接精确续播到目标歌曲，
   * 不再依赖 myListUpdate → useWatchList 的间接判断，也不依赖“基准索引 + 播放模式”的推导。
   */
  const removeMusics = async(listId, ids) => {
    const nextId = getRemovalNextId(listId, ids)
    const shouldPlayNext = nextId !== undefined
    if (shouldPlayNext) removalNextHandled.value = true
    await removeListMusics({ listId, ids })
    if (shouldPlayNext) {
      void playNext(true, nextId).finally(() => {
        removalNextHandled.value = false
      })
      // 兜底清理，避免 useWatchList 未触发时标记残留
      setTimeout(() => {
        removalNextHandled.value = false
      }, 3000)
    }
  }

  const handleSearch = index => {
    const info = list.value[index]
    router.push({
      path: '/search',
      query: {
        text: `${info.name} ${info.singer}`,
      },
    })
  }

  const handleOpenMusicDetail = index => {
    const minfo = list.value[index]
    const url = musicSdk[minfo.source]?.getMusicDetailPageUrl(toOldMusicInfo(minfo))
    if (!url) return
    openUrl(url)
  }

  const handleCopyName = index => {
    const minfo = list.value[index]
    clipboardWriteText(formatMusicName(appSetting['download.fileName'], minfo.name, minfo.singer))
  }

  const handleDislikeMusic = async(index) => {
    const minfo = list.value[index]
    const confirm = await dialog.confirm({
      message: minfo.singer ? t('lists__dislike_music_singer_tip', { name: minfo.name, singer: minfo.singer }) : t('lists__dislike_music_tip', { name: minfo.name }),
      cancelButtonText: t('cancel_button_text_2'),
      confirmButtonText: t('confirm_button_text'),
    })
    if (!confirm) return
    await addDislikeInfo([{ name: minfo.name, singer: minfo.singer }])
    if (hasDislike(playMusicInfo.musicInfo)) {
      playNext(true)
    }
  }

  const removeSelectedMusics = async() => {
    const confirm = await (selectedList.value.length > 1
      ? dialog.confirm({
        message: t('lists__remove_music_tip', { len: selectedList.value.length }),
        confirmButtonText: t('lists__remove_tip_button'),
        focusConfirm: true,
      })
      : Promise.resolve(true)
    )
    if (!confirm) return
    await removeMusics(props.listId, selectedList.value.map(m => m.id))
    removeAllSelect()
  }

  const handleRemoveMusic = async(index, single) => {
    if (selectedList.value.length && !single) {
      await removeSelectedMusics()
    } else {
      void removeMusics(props.listId, [list.value[index].id])
    }
  }

  // Delete 键删除选中的歌曲（单选或多选）
  // 输入框内按键已被键盘系统拦截（isEditing），不会广播 key_delete_down，无需再做焦点判断
  const handle_key_delete_down = ({ event }) => {
    if (!selectedList.value.length) return
    event.preventDefault()
    if (event.repeat) return
    void removeSelectedMusics()
  }
  onBeforeUnmount(() => {
    window.key_event.off('key_delete_down', handle_key_delete_down)
  })
  window.key_event.on('key_delete_down', handle_key_delete_down)

  /**
   * 删除歌单中本地已存在的歌曲（仅从列表移除，不删除本地文件）
   */
  const handleRemoveDownloaded = async() => {
    // 先刷新索引，避免刚进入页面时索引为空导致全部判为未下载
    await refreshDownloadedIndex()
    const ids = list.value.filter(item => isMusicDownloaded(item)).map(item => item.id)
    if (!ids.length) {
      showToast(t('lists__remove_downloaded_empty'))
      return
    }
    const confirm = await dialog.confirm({
      message: t('lists__remove_downloaded_tip', { len: ids.length }),
      confirmButtonText: t('lists__remove_tip_button'),
    })
    if (!confirm) return
    await removeMusics(props.listId, ids)
    removeAllSelect()
  }

  return {
    handleSearch,
    handleOpenMusicDetail,
    handleCopyName,
    handleDislikeMusic,
    handleRemoveMusic,
    handleRemoveDownloaded,
  }
}
