// The 3D map renderer: three.js (0.179.1, the version PSV already ships)
// behind a small framework-free API. It is only ever reached through a
// dynamic import() from Map3DCanvas.vue, so none of three's map code is in
// the viewer's first bundle.
//
// Coordinates: "local" = the space of `modelRoot`'s children, i.e. the glTF
// scene as exported. Markers are stored in it; `modelRoot.matrix` applies
// the saved transform (shared/utils/map3d/transform.ts).
//
// Rendering is on demand: a frame is drawn only when something changed
// (camera, controls damping, transform, resize, a camera flight), and not at
// all while paused (tab hidden, map off screen, or closed).

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { MapFloor, MapTransform, Vec3, CameraMode } from '~/shared/utils/map3d/doc'
import { floorForHeight } from '~/shared/utils/map3d/doc'
import type { MapQuality } from '~/shared/utils/map3d/quality'
import type { MapFileSet } from '~/shared/utils/map3d/files'
import { heightAboveGround, transformMatrix4, worldBox, frameBox, easeInOutCubic, lerpVec, isUsableBox, boxSize, type Box3 } from '~/shared/utils/map3d/transform'

export class MapModelError extends Error {
  constructor(public code: 'parse' | 'empty' | 'texture' | 'missing-file' | 'too-complex' | 'webgl', message: string) {
    super(message)
  }
}

export interface ModelInfo { localBox: Box3; triangles: number; meshes: number }
export interface ProjectedPoint { x: number; y: number; visible: boolean; depth: number }
export interface CameraView { mode: CameraMode; position: Vec3; target: Vec3 }

export interface MapEngine {
  loadFromBuffer(buf: ArrayBuffer, format: 'glb' | 'gltf', baseUrl: string): Promise<ModelInfo>
  loadFromFiles(set: MapFileSet): Promise<ModelInfo>
  setTransform(t: MapTransform): void
  setFloors(floors: MapFloor[], hidden: Set<string>): void
  setMode(mode: CameraMode, animate?: boolean): void
  getMode(): CameraMode
  fit(animate?: boolean): void
  flyTo(view: { position: Vec3; target: Vec3; aspect?: number }, animate?: boolean): void
  focusLocal(p: Vec3, animate?: boolean): void
  getView(): CameraView
  pick(clientX: number, clientY: number): { local: Vec3; normal: Vec3 | null } | null
  project(points: Vec3[]): ProjectedPoint[]
  resize(): void
  setActive(active: boolean): void
  requestRender(): void
  setControlsEnabled(on: boolean): void
  snapshot(type?: string, quality?: number): Promise<Blob | null>
  /** For tests: GPU object counts. */
  stats(): { geometries: number; textures: number; calls: number; triangles: number }
  dispose(): void
}

export interface EngineOptions {
  canvas: HTMLCanvasElement
  quality: MapQuality
  reducedMotion?: boolean
  onFrame?: () => void
  onContextLost?: () => void
  onContextRestored?: () => void
}

const DECODER_DRACO = '/decoders/draco/'
const DECODER_BASIS = '/decoders/basis/'
const BG = new THREE.Color('#efebe4') // warm stone, matches the app's light surfaces
const FLIGHT_MS = 450

export function createMapEngine(opts: EngineOptions): MapEngine {
  const { canvas, quality } = opts
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.antialias, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false })
  } catch {
    throw new MapModelError('webgl', 'This device can\'t show 3D maps.')
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = quality.shadows
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.background = BG.clone()

  // Restrained daylight: soft sky fill, one warm sun, optional room reflections.
  const hemi = new THREE.HemisphereLight(0xfdfbf7, 0xcfc6b8, 1.1)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff4e6, 1.6)
  sun.position.set(30, 50, 20)
  sun.castShadow = quality.shadows
  if (quality.shadows) {
    sun.shadow.mapSize.set(quality.level === 'high' ? 2048 : 1024, quality.level === 'high' ? 2048 : 1024)
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02
    sun.shadow.radius = 4
  }
  scene.add(sun, sun.target)

  // Soft room reflections for PBR materials. Built after the model is on
  // screen (it costs a few shader compiles), so it never delays the map.
  let pmrem: THREE.PMREMGenerator | null = null
  let envTex: THREE.Texture | null = null
  let envTimer: ReturnType<typeof setTimeout> | null = null
  function buildEnvironment() {
    envTimer = null
    if (!quality.environment || envTex || disposed || lost) return
    pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    envTex = pmrem.fromScene(room, 0.04).texture
    scene.environment = envTex
    scene.environmentIntensity = 0.55
    room.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.() })
    pmrem.dispose()
    pmrem = null
    requestRender()
  }

  // Ground: a faint shadow catcher so the building sits on something.
  const groundGeo = new THREE.CircleGeometry(1, 64)
  const groundMat = new THREE.ShadowMaterial({ opacity: 0.16 })
  const ground = new THREE.Mesh(groundGeo, groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  ground.visible = quality.shadows
  scene.add(ground)

  const modelRoot = new THREE.Group()
  modelRoot.matrixAutoUpdate = false
  scene.add(modelRoot)

  // Cameras: perspective for orbiting, orthographic for plan and isometric.
  const persp = new THREE.PerspectiveCamera(40, 1, 0.05, 5000)
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 5000)
  let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = persp
  let mode: CameraMode = 'perspective'

  const controls = new OrbitControls(persp, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.12
  controls.screenSpacePanning = true
  controls.maxPolarAngle = Math.PI * 0.49 // never under the ground
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
  controls.zoomToCursor = true

  const loadingManager = new THREE.LoadingManager()
  const draco = new DRACOLoader(loadingManager).setDecoderPath(DECODER_DRACO)
  const ktx2 = new KTX2Loader(loadingManager).setTranscoderPath(DECODER_BASIS)
  try { ktx2.detectSupport(renderer) } catch { /* KTX2 textures will fail with a clear error */ }
  const loader = new GLTFLoader(loadingManager)
  loader.setDRACOLoader(draco)
  loader.setKTX2Loader(ktx2)
  loader.setMeshoptDecoder(MeshoptDecoder)

  let model: THREE.Object3D | null = null
  let localBox: Box3 | null = null
  let transform: MapTransform | null = null
  // Centre of each mesh in local space, for floor visibility by height.
  const meshCenter = new Map<THREE.Object3D, Vec3>()
  const raycaster = new THREE.Raycaster()
  let active = true
  let disposed = false
  let dirty = true
  let raf = 0
  let flight: { from: CameraView; to: CameraView; start: number } | null = null
  let lost = false
  let floorState: { floors: MapFloor[]; hidden: Set<string> } = { floors: [], hidden: new Set() }

  function schedule() {
    if (disposed || !active || raf || lost) return
    raf = requestAnimationFrame(frame)
  }
  function requestRender() { dirty = true; schedule() }

  function frame(now: number) {
    raf = 0
    if (disposed || !active || lost) return
    let moving = false
    if (flight) {
      const t = Math.min(1, (now - flight.start) / FLIGHT_MS)
      const k = easeInOutCubic(t)
      const pos = lerpVec(flight.from.position, flight.to.position, k)
      const tgt = lerpVec(flight.from.target, flight.to.target, k)
      camera.position.set(pos[0], pos[1], pos[2])
      controls.target.set(tgt[0], tgt[1], tgt[2])
      if (t >= 1) { flight = null; applyModeLimits() }
      moving = true
    }
    if (controls.update()) moving = true
    if (dirty || moving) {
      renderer.render(scene, camera)
      dirty = false
      opts.onFrame?.()
    }
    if (moving || flight) schedule()
  }
  controls.addEventListener('change', requestRender)
  controls.addEventListener('start', () => { if (flight) { flight = null; applyModeLimits() } })

  function onLost(e: Event) {
    e.preventDefault() // lets the browser restore it
    lost = true
    if (raf) { cancelAnimationFrame(raf); raf = 0 }
    opts.onContextLost?.()
  }
  function onRestored() {
    lost = false
    // three re-creates its GL state on restore; everything re-uploads on the next draw.
    opts.onContextRestored?.()
    requestRender()
  }
  canvas.addEventListener('webglcontextlost', onLost, false)
  canvas.addEventListener('webglcontextrestored', onRestored, false)

  function clearModel() {
    if (!model) return
    modelRoot.remove(model)
    disposeObject(model)
    model = null
    localBox = null
    meshCenter.clear()
  }

  function prepare(gltfScene: THREE.Object3D): ModelInfo {
    gltfScene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(gltfScene)
    const lb: Box3 = { min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] }
    if (box.isEmpty() || !isUsableBox(lb) || Math.max(...boxSize(lb)) <= 0) {
      disposeObject(gltfScene)
      throw new MapModelError('empty', 'This model has no visible size. Check it in Blender and export again.')
    }
    let triangles = 0
    let meshes = 0
    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy())
    const tmp = new THREE.Box3()
    gltfScene.traverse((o: any) => {
      if (!o.isMesh) return
      meshes++
      const g = o.geometry as THREE.BufferGeometry
      const count = g.index ? g.index.count : (g.attributes.position?.count ?? 0)
      triangles += Math.floor(count / 3)
      o.castShadow = quality.shadows
      o.receiveShadow = quality.shadows
      o.frustumCulled = true
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of mats) {
        for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
          if (m?.[k]) m[k].anisotropy = maxAniso
        }
      }
      tmp.setFromObject(o)
      meshCenter.set(o, [(tmp.min.x + tmp.max.x) / 2, (tmp.min.y + tmp.max.y) / 2, (tmp.min.z + tmp.max.z) / 2])
    })
    if (triangles > quality.maxTriangles * 1.5) {
      disposeObject(gltfScene)
      throw new MapModelError('too-complex', `This model has about ${Math.round(triangles / 1000)}k triangles, too many for this device.`)
    }
    model = gltfScene
    localBox = lb
    modelRoot.add(gltfScene)
    if (transform) applyTransform()
    requestRender()
    if (quality.environment && !envTex && !envTimer) envTimer = setTimeout(buildEnvironment, 120)
    return { localBox: lb, triangles, meshes }
  }

  function parse(data: ArrayBuffer | string, baseUrl: string): Promise<THREE.Object3D> {
    return new Promise((resolve, reject) => {
      try {
        loader.parse(data, baseUrl, (gltf: any) => resolve(gltf.scene), (err: any) => reject(classify(err)))
      } catch (err) {
        reject(classify(err))
      }
    })
  }

  function classify(err: any): MapModelError {
    const msg = String(err?.message ?? err ?? '')
    if (/ktx|basis|texture|image/i.test(msg)) return new MapModelError('texture', 'A texture in this model can\'t be shown. Re-export with PNG, JPG or WebP textures.')
    if (/fetch|404|load/i.test(msg)) return new MapModelError('missing-file', 'A file this model needs could not be loaded.')
    return new MapModelError('parse', 'This model file is damaged or not a valid glTF 2.0 model.')
  }

  function applyTransform() {
    if (!transform) return
    modelRoot.matrix.fromArray(transformMatrix4(transform))
    modelRoot.matrixWorldNeedsUpdate = true
    modelRoot.updateMatrixWorld(true)
    if (localBox) {
      const wb = worldBox(localBox, transform)
      const size = boxSize(wb)
      const r = Math.max(1, Math.hypot(size[0], size[2]))
      ground.scale.setScalar(r * 1.6)
      ground.position.set(0, wb.min[1] - 0.002, 0)
      // Shadow camera hugs the model so shadows stay sharp.
      const sc = sun.shadow.camera as THREE.OrthographicCamera
      sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r
      sc.near = 0.1; sc.far = r * 6
      sun.position.set(r * 0.9, r * 1.6, r * 0.6)
      sun.target.position.set(0, 0, 0)
      sc.updateProjectionMatrix()
      persp.far = Math.max(1000, r * 40)
      ortho.far = persp.far
      persp.near = Math.max(0.01, r / 2000)
      persp.updateProjectionMatrix()
      controls.maxDistance = r * 12
      controls.minDistance = Math.max(0.2, r / 200)
    }
    // Floor bands are heights in metres, so a new scale/offset re-sorts meshes.
    if (floorState.floors.length) api.setFloors(floorState.floors, floorState.hidden)
    requestRender()
  }

  function currentWorldBox(): Box3 | null {
    if (!localBox || !transform) return null
    return worldBox(localBox, transform)
  }

  function size() {
    const w = canvas.clientWidth || canvas.parentElement?.clientWidth || 1
    const h = canvas.clientHeight || canvas.parentElement?.clientHeight || 1
    return { w, h }
  }

  function syncOrthoFrustum() {
    const { w, h } = size()
    const aspect = w / h
    const wb = currentWorldBox()
    const r = wb ? Math.max(1, Math.hypot(...boxSize(wb)) / 2) : 10
    ortho.left = -r * aspect; ortho.right = r * aspect; ortho.top = r; ortho.bottom = -r
    ortho.updateProjectionMatrix()
  }

  function useCamera(next: CameraMode) {
    const prevTarget = controls.target.clone()
    const prevPos = camera.position.clone()
    mode = next
    const nextCam = next === 'perspective' ? persp : ortho
    if (nextCam !== camera) {
      nextCam.position.copy(prevPos)
      camera = nextCam
      ;(controls as any).object = camera
      if (camera === ortho) syncOrthoFrustum()
      controls.target.copy(prevTarget)
    }
    // Free limits while the camera flies; the mode's own limits apply on arrival.
    controls.minPolarAngle = 0
    controls.maxPolarAngle = Math.PI * 0.49
  }

  /** Plan view looks straight down (turning around the vertical still works). */
  function applyModeLimits() {
    controls.maxPolarAngle = mode === 'top' ? 0.0001 : Math.PI * 0.49
  }

  function viewFor(m: CameraMode): CameraView | null {
    const wb = currentWorldBox()
    if (!wb) return null
    const { w, h } = size()
    const f = frameBox(wb, m, { fovDeg: persp.fov, aspect: w / h, northDeg: transform?.north_deg ?? 0 })
    return { mode: m, position: f.position, target: f.target }
  }

  function flyTo(input: { position: Vec3; target: Vec3; aspect?: number }, animate = true) {
    const view = fitToScreen(input)
    if (!animate || opts.reducedMotion) {
      camera.position.set(...view.position)
      controls.target.set(...view.target)
      if (camera === ortho) { ortho.zoom = 1; ortho.updateProjectionMatrix() }
      flight = null
      applyModeLimits()
      requestRender()
      return
    }
    flight = { from: getView(), to: { mode, ...view }, start: performance.now() }
    if (camera === ortho) { ortho.zoom = 1; ortho.updateProjectionMatrix() }
    requestRender()
  }

  /** A view saved on a wider screen: step back along the same line so its width still fits. */
  function fitToScreen(v: { position: Vec3; target: Vec3; aspect?: number }): { position: Vec3; target: Vec3 } {
    const { w, h } = size()
    const now = w / Math.max(1, h)
    if (!v.aspect || now >= v.aspect) return { position: v.position, target: v.target }
    const k = Math.min(3, v.aspect / now)
    const p = v.position, t = v.target
    return { position: [t[0] + (p[0] - t[0]) * k, t[1] + (p[1] - t[1]) * k, t[2] + (p[2] - t[2]) * k], target: t }
  }

  function getView(): CameraView {
    return { mode, position: camera.position.toArray() as Vec3, target: controls.target.toArray() as Vec3 }
  }

  function resize() {
    const { w, h } = size()
    renderer.setSize(w, h, false)
    persp.aspect = w / h
    persp.updateProjectionMatrix()
    syncOrthoFrustum()
    requestRender()
  }

  const v = new THREE.Vector3()
  const inv = new THREE.Matrix4()

  const api: MapEngine = {
    async loadFromBuffer(buf, format, baseUrl) {
      clearModel()
      const data = format === 'gltf' ? new TextDecoder().decode(buf) : buf
      return prepare(await parse(data, baseUrl))
    },
    async loadFromFiles(set) {
      clearModel()
      const urls = new Map<string, string>()
      for (const [name, file] of set.assets) urls.set(name.toLowerCase(), URL.createObjectURL(file))
      loadingManager.setURLModifier((url: string) => {
        if (url.startsWith('data:') || url.startsWith('blob:')) return url
        let rel = url
        try { rel = decodeURIComponent(url) } catch { /* keep */ }
        rel = rel.replace(/^\.\//, '').toLowerCase()
        // Only files from this drop; anything else resolves to nothing.
        return urls.get(rel) ?? 'data:,'
      })
      try {
        const buf = await set.main.arrayBuffer()
        const data = set.format === 'gltf' ? new TextDecoder().decode(buf) : buf
        return prepare(await parse(data, ''))
      } finally {
        loadingManager.setURLModifier(undefined as any)
        for (const u of urls.values()) URL.revokeObjectURL(u)
      }
    },
    setTransform(t) {
      transform = t
      applyTransform()
    },
    setFloors(floors, hidden) {
      floorState = { floors, hidden }
      if (!model) return
      for (const [mesh, c] of meshCenter) {
        // Floors are bands of height above the model's ground, in metres.
        const f = floors.length && transform ? floorForHeight(floors, heightAboveGround(transform, c)) : null
        mesh.visible = !(f && hidden.has(f))
      }
      requestRender()
    },
    setMode(m, animate = true) {
      useCamera(m)
      const view = viewFor(m)
      if (view) flyTo(view, animate)
      else requestRender()
    },
    getMode: () => mode,
    fit(animate = true) {
      const view = viewFor(mode)
      if (view) flyTo(view, animate)
    },
    flyTo,
    focusLocal(p, animate = true) {
      if (!transform) return
      v.set(p[0], p[1], p[2]).applyMatrix4(modelRoot.matrixWorld)
      const tgt: Vec3 = [v.x, v.y, v.z]
      const offset = camera.position.clone().sub(controls.target)
      const wb = currentWorldBox()
      const r = wb ? Math.max(2, Math.hypot(...boxSize(wb)) / 4) : 10
      if (offset.length() > r * 1.6) offset.setLength(r * 1.6)
      flyTo({ position: [tgt[0] + offset.x, tgt[1] + offset.y, tgt[2] + offset.z], target: tgt }, animate)
    },
    getView,
    pick(clientX, clientY) {
      if (!model) return null
      const rect = canvas.getBoundingClientRect()
      const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const hits = raycaster.intersectObject(model, true).filter((h: any) => h.object.visible && isVisibleChain(h.object))
      const hit = hits[0]
      if (!hit) return null
      inv.copy(modelRoot.matrixWorld).invert()
      const local = hit.point.clone().applyMatrix4(inv)
      let normal: Vec3 | null = null
      if (hit.face) {
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).transformDirection(inv)
        normal = [n.x, n.y, n.z]
      }
      return { local: [local.x, local.y, local.z], normal }
    },
    project(points) {
      const { w, h } = size()
      camera.updateMatrixWorld()
      return points.map((p) => {
        v.set(p[0], p[1], p[2]).applyMatrix4(modelRoot.matrixWorld).project(camera)
        const visible = v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1.1 && Math.abs(v.y) <= 1.1
        return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, visible, depth: v.z }
      })
    },
    resize,
    setActive(on) {
      active = on
      if (on) requestRender()
      else if (raf) { cancelAnimationFrame(raf); raf = 0 }
    },
    requestRender,
    setControlsEnabled(on) { controls.enabled = on },
    snapshot(type = 'image/webp', q = 0.82) {
      renderer.render(scene, camera) // draw now so the buffer holds this frame
      return new Promise(resolve => canvas.toBlob(b => resolve(b), type, q))
    },
    stats() {
      return {
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      if (envTimer) clearTimeout(envTimer)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      controls.dispose()
      clearModel()
      groundGeo.dispose()
      groundMat.dispose()
      envTex?.dispose()
      pmrem?.dispose()
      sun.shadow.map?.dispose()
      draco.dispose()
      ktx2.dispose()
      renderer.renderLists.dispose()
      renderer.dispose()
      // Give the GPU memory back now rather than at garbage collection.
      try { renderer.forceContextLoss() } catch { /* already lost */ }
    },
  }

  resize()
  return api
}

function isVisibleChain(o: THREE.Object3D | null): boolean {
  for (let p = o; p; p = p.parent) if (!p.visible) return false
  return true
}

/** Free every geometry, material and texture under `root`. */
export function disposeObject(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>()
  root.traverse((o: any) => {
    o.geometry?.dispose?.()
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
    for (const m of mats) {
      for (const k of Object.keys(m)) {
        const val = m[k]
        if (val && val.isTexture) textures.add(val)
      }
      m.dispose?.()
    }
  })
  for (const t of textures) {
    ;(t as any).source?.data?.close?.() // ImageBitmap
    t.dispose()
  }
}
