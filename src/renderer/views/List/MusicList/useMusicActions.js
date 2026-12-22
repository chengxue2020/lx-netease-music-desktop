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
import { updatePlayIndex } from '@renderer/store/player/action'
import { playMusicInfo, removalNextHandled } from '@renderer/store/player/state'
import { isMusicDownloaded, refreshDownloadedIndex } from '@renderer/store/download/downloadedIndex'
import { showToast } from '@renderer/utils/showToast'


export default ({ props, list, selectedList, removeAllSelect }) => {
  const router = useRouter()
  const t = useI18n()

  /**
   * 从列表删除歌曲：如果删掉了当前正在播放的歌曲，直接在这里触发续播，
   * 不再依赖 myListUpdate → useWatchList 的间接判断（那条链路偶发不命中）。
   */
  const removeMusics = async(listId, ids) => {
    const currentId = playMusicInfo.musicInfo?.id
    const shouldPlayNext = !!currentId && !playMusicInfo.isTempPlay && ids.includes(currentId)
    if (shouldPlayNext) removalNextHandled.value = true
    await removeListMusics({ listId, ids })
    if (shouldPlayNext) {
      // 让 getPlayIndex 消费删除前记录的接续目标，修正 playerPlayIndex
      updatePlayIndex()
      void playNext(true).finally(() => {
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
