import { useEffect } from 'react'
import { ConfirmHost } from './components/ui'
import { Toasts } from './components/Toasts'
import { Home } from './pages/Home'
import { Content } from './pages/Content'
import { Autoclip } from './pages/Autoclip'
import { SoundToText } from './pages/SoundToText'
import { GudangIde } from './pages/GudangIde'
import { CharacterSheetMaker } from './pages/CharacterSheetMaker'
import { AssetPresenter } from './pages/AssetPresenter'
import { ProductSheetMaker } from './pages/ProductSheetMaker'
import { Product } from './pages/Product'
import { VideoProductPage } from './pages/video-product/VideoProductPage'
import { Projects } from './pages/Projects'
import { SeriesDetail } from './pages/SeriesDetail'
import { ProjectPage } from './pages/project/ProjectPage'
import { Settings } from './pages/Settings'
import { useApp } from './store/app'
import { useProject } from './store/project'

const KIND_LABEL: Record<string, string> = {
  image: 'Gambar',
  sheet: 'Lembar karakter',
  video: 'Video AI',
  tts: 'Suara',
  translate: 'Terjemahan caption',
  thumbnail: 'Thumbnail',
  export: 'Ekspor'
}

export function App() {
  const route = useApp((s) => s.route)

  useEffect(() => {
    const p = useProject.getState
    const offs = [
      window.api.on.job((job) => {
        p().upsertJob(job)
        const { toast } = useApp.getState()
        if (job.status === 'failed' && job.error) toast('error', `${KIND_LABEL[job.kind] ?? 'Proses'} gagal: ${job.error}`)
        if (job.status === 'done' && job.kind === 'export' && job.message) {
          const path = job.message
          toast('success', 'Video selesai diekspor.', { label: 'Buka folder', run: () => void window.api.exporter.reveal(path) })
        }
      }),
      window.api.on.project((e) => {
        if (p().project?.id === e.projectId) p().applyProject(e.patch)
      }),
      window.api.on.clip((e) => p().applyClip(e.clipId, e.patch)),
      window.api.on.character((e) => p().applyCharacter(e.characterId, e.patch)),
      window.api.on.asset((a) => p().addAsset(a))
    ]
    return () => offs.forEach((off) => off())
  }, [])

  // Finish any pending save before the window closes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent): void => {
      const s = useProject.getState()
      if (s.saveState === 'dirty' || s.saveState === 'saving') {
        e.preventDefault()
        e.returnValue = ''
        void s.flush().then(() => window.close())
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  return (
    <>
      {route.name === 'home' && <Home />}
      {route.name === 'projects' && <Projects />}
      {route.name === 'content' && <Content />}
      {route.name === 'product' && <Product />}
      {route.name === 'videoproduct' && <VideoProductPage id={route.id} />}
      {route.name === 'autoclip' && <Autoclip />}
      {route.name === 'soundtotext' && <SoundToText />}
      {route.name === 'gudangide' && <GudangIde />}
      {route.name === 'charactersheet' && <CharacterSheetMaker />}
      {route.name === 'presenter' && <AssetPresenter />}
      {route.name === 'productsheet' && <ProductSheetMaker />}
      {route.name === 'settings' && <Settings />}
      {route.name === 'series' && <SeriesDetail id={route.id} />}
      {route.name === 'project' && <ProjectPage id={route.id} />}
      <Toasts />
      <ConfirmHost />
    </>
  )
}
