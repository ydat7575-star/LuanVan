import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import './styles.css'

const ITEM_SPECS = {
  bed: { label: 'Giường', size: [1.8, 2.0, 0.45], color: 0x8a4c22 },
  sofa: { label: 'Sofa', size: [2.1, 0.9, 0.45], color: 0x526f8a },
  table: { label: 'Bàn', size: [1.4, 0.8, 0.08], color: 0x84562f },
  chair: { label: 'Ghế', size: [0.5, 0.5, 0.45], color: 0x764a2c },
  wardrobe: { label: 'Tủ', size: [1.2, 0.55, 2.0], color: 0x775337 },
  toilet: { label: 'Toilet', size: [0.7, 0.9, 0.45], color: 0xf0f3f6 },
}
const SUPPORTED_FURNITURE_TYPES = new Set(Object.keys(ITEM_SPECS))

const state = {
  data: null,
  activeFloor: '',
  itemType: 'bed',
  placeMode: false,
  viewMode: 'active',
  walkMode: false,
  renderMode: false,
  placed: [],
  selected: null,
  aimed: null,
  previewRotation: 0,
  modelScaleMmPx: null,
}

const root = document.getElementById('root')
root.innerHTML = `
  <div class="app">
    <aside class="sidebar">
      <h1>JSON Home Builder</h1>
      <p>JSON → nhà 3D → bố trí nội thất.</p>
      <h2>1. Mở mô hình</h2>
      <input id="file-input" type="file" accept="application/json,.json">
      <h2>2. Đặt đồ</h2>
      <div class="controls">
        <label>Tầng<select id="floor-select" disabled><option>Chưa có dữ liệu</option></select></label>
        <label>Hiển thị<select id="view-select"><option value="active">Chỉ tầng đang chọn</option><option value="all">Toàn bộ công trình</option></select></label>
        <label>Đồ vật<select id="item-select">${Object.entries(ITEM_SPECS).map(([key, value]) => `<option value="${key}">${value.label}</option>`).join('')}</select></label>
        <button id="place-button" disabled>Bật chế độ đặt đồ</button>
      </div>
      <h2>3. Chỉnh đồ đang chọn</h2>
      <div class="controls">
        <button id="rotate-left" class="secondary" disabled>Xoay trái 15°</button>
        <button id="rotate-right" class="secondary" disabled>Xoay phải 15°</button>
        <button id="delete-button" class="danger" disabled>Xóa đồ đang chọn</button>
        <button id="download-button" class="secondary" disabled>Tải JSON bố trí</button>
      </div>
      <h2>4. Camera & render</h2>
      <div class="controls">
        <button id="walk-button" class="secondary">Đi bộ WASD (Tắt)</button>
        <button id="home-button" class="secondary">Về điểm bắt đầu WASD (B)</button>
        <button id="render-button" class="secondary">Render (Tắt)</button>
      </div>
      <p class="hint">Orbit: chuột trái xoay, chuột phải pan, lăn để zoom. Nhấn M để bật/tắt chế độ đi bộ; dùng WASD, giữ Shift để chạy, Space/C để lên xuống và B để quay lại điểm bắt đầu. Nhấn F để bật/tắt chế độ xây. Đặt đồ: nhấn R để xoay 15°, click/E để xác nhận; X hoặc Delete để xóa. Esc để thả chuột.</p>
      <div id="selected-info" class="selected" hidden></div>
    </aside>
    <main id="viewport" class="canvas"><div id="status" class="status">Chọn building.json để bắt đầu</div><div id="crosshair" class="crosshair" hidden></div></main>
  </div>`

const viewport = document.getElementById('viewport')
const scene = new THREE.Scene()
const editorBackground = new THREE.Color(0x9bb9d1)
scene.background = editorBackground

function createSkyTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const context = canvas.getContext('2d')
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height)
  gradient.addColorStop(0, '#3f82c6')
  gradient.addColorStop(.55, '#91c7e8')
  gradient.addColorStop(1, '#eaf5f7')
  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, canvas.height)
  const sunGlow = context.createRadialGradient(760, 105, 8, 760, 105, 95)
  sunGlow.addColorStop(0, 'rgba(255,250,218,1)')
  sunGlow.addColorStop(.18, 'rgba(255,238,170,.9)')
  sunGlow.addColorStop(1, 'rgba(255,240,190,0)')
  context.fillStyle = sunGlow
  context.fillRect(640, 0, 240, 220)
  context.fillStyle = 'rgba(255,255,255,.28)'
  ;[[110,160,150,24], [430,115,190,28], [870,205,135,20]].forEach(([x, y, width, height]) => {
    context.beginPath()
    context.ellipse(x, y, width, height, 0, 0, Math.PI * 2)
    context.fill()
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
const skyTexture = createSkyTexture()

function createContactShadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(64, 64, 3, 64, 64, 62)
  gradient.addColorStop(0, 'rgba(0,0,0,.72)')
  gradient.addColorStop(.45, 'rgba(0,0,0,.34)')
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}
const contactShadowTexture = createContactShadowTexture()

const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 500)
camera.position.set(12, -18, 14)
camera.up.set(0, 0, 1)

let renderer
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.localClippingEnabled = true
} catch (error) {
  viewport.innerHTML = `<div class="fatal"><b>Không tạo được WebGL.</b><br>${error.message}</div>`
  throw error
}
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
viewport.appendChild(renderer.domElement)

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.target.set(0, 0, 1.5)

const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
const ssaoPass = new SSAOPass(scene, camera, 1, 1)
ssaoPass.kernelRadius = 8
ssaoPass.minDistance = 0.001
ssaoPass.maxDistance = 0.06
composer.addPass(ssaoPass)
composer.addPass(new OutputPass())

const ambient = new THREE.HemisphereLight(0xffffff, 0x53657b, 1.4)
scene.add(ambient)
const sun = new THREE.DirectionalLight(0xffffff, 2.2)
sun.position.set(10, -8, 18)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.color.set(0xfff0d1)
sun.shadow.bias = -.0003
sun.shadow.normalBias = .025
sun.shadow.radius = 2
scene.add(sun, sun.target)

const sunDirection = new THREE.Vector3(.45, -.55, .7).normalize()

const modelGroup = new THREE.Group()
const placedGroup = new THREE.Group()
const previewGroup = new THREE.Group()
const landscapeGroup = new THREE.Group()

scene.add(landscapeGroup, modelGroup, placedGroup, previewGroup)

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const placementPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
let pointerStart = null
const heldKeys = new Set()
const clock = new THREE.Clock()
let walkYaw = 0
let walkPitch = 0
const walkStartPosition = new THREE.Vector3()
let walkStartYaw = 0
let walkStartPitch = 0
let placementPreview = null
let previewPositionValid = false
const previewPosition = new THREE.Vector3()

const el = (id) => document.getElementById(id)
const point = (value) => Array.isArray(value) ? value : [value?.x ?? 0, value?.y ?? 0]
const median = (values) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
const inferredScaleMmPx = (floor) => {
  const candidates = (floor?.doors ?? []).flatMap((opening) => {
    const [startX, startY] = point(opening.gap_start)
    const [endX, endY] = point(opening.gap_end)
    const gapPixels = Math.hypot(endX - startX, endY - startY)
    const designWidthMm = Number(String(opening.size_text ?? '').toUpperCase().split('X')[0])
    const candidate = designWidthMm / gapPixels
    return Number.isFinite(candidate) && candidate >= .25 && candidate <= 25 ? [candidate] : []
  })
  return median(candidates)
}
const scaleOf = (floor) => {
  const explicitScale = Number(floor?.scale_mm_px)
  const scaleMmPx = Number.isFinite(explicitScale) && explicitScale > 0
    ? explicitScale
    : (state.modelScaleMmPx ?? inferredScaleMmPx(floor) ?? 2.56)
  return scaleMmPx / 1000
}
const elevationOf = (floor) => Number(floor?.elevation ?? 0) / 1000
const radians = (degrees = 0) => -Number(degrees) * Math.PI / 180
const activeFloor = () => state.data?.floors?.find((floor) => String(floor.id) === state.activeFloor) ?? state.data?.floors?.[0]

function closestPointOnSegment2D(pointX, pointY, startX, startY, endX, endY) {
  const dx = endX - startX
  const dy = endY - startY
  const lengthSquared = dx * dx + dy * dy
  const ratio = lengthSquared > 1e-9
    ? THREE.MathUtils.clamp(((pointX - startX) * dx + (pointY - startY) * dy) / lengthSquared, 0, 1)
    : 0
  return new THREE.Vector2(startX + dx * ratio, startY + dy * ratio)
}

function nearestWallPoint(floor, worldX, worldY, scale, normalAxis = null) {
  let nearest = null
  ;(floor.walls ?? []).forEach((wall) => {
    const polygon = (wall.polygon ?? []).map(point)
    polygon.forEach(([startPx, startPy], index) => {
      const [endPx, endPy] = polygon[(index + 1) % polygon.length] ?? []
      if (![startPx, startPy, endPx, endPy].every((value) => Number.isFinite(Number(value)))) return
      const candidate = closestPointOnSegment2D(
        worldX,
        worldY,
        Number(startPx) * scale,
        -Number(startPy) * scale,
        Number(endPx) * scale,
        -Number(endPy) * scale,
      )
      const towardCandidate = candidate.clone().sub(new THREE.Vector2(worldX, worldY))
      const distance = candidate.distanceTo(new THREE.Vector2(worldX, worldY))
      if (normalAxis && distance > 1e-8) {
        towardCandidate.normalize()
        // Bỏ qua bức tường nằm bên hông vật thể. Nó không thể là tường tựa lưng
        // nếu pháp tuyến tới tường gần vuông góc với trục trước/sau của model.
        if (Math.abs(normalAxis.dot(towardCandidate)) < .55) return
      }
      if (!nearest || distance < nearest.distance) nearest = { point: candidate, distance }
    })
  })
  return nearest
}

function sourceFurnitureSize(furniture, type, scale) {
  const fallback = ITEM_SPECS[type]?.size ?? ITEM_SPECS.chair.size
  const widthPixels = Math.abs(Number(furniture.width_pixels ?? 0))
  const heightPixels = Math.abs(Number(furniture.height_pixels ?? 0))
  if (!widthPixels || !heightPixels) return fallback

  const longSide = Math.max(widthPixels, heightPixels) * scale
  const shortSide = Math.min(widthPixels, heightPixels) * scale
  if (type === 'bed') {
    // Model giường có chiều ngang theo +X cục bộ và chiều dài theo +Y cục bộ.
    // Bám theo bbox nhận diện để giường không rộng hơn phòng hoặc xuyên qua tường.
    return [
      THREE.MathUtils.clamp(shortSide, .8, 2.2),
      THREE.MathUtils.clamp(longSide, 1.45, 2.5),
      fallback[2],
    ]
  }
  if (type === 'sofa') {
    // Sofa dùng cạnh dài làm chiều ngang và cạnh ngắn làm chiều sâu.
    return [
      THREE.MathUtils.clamp(longSide, .65, 3.2),
      THREE.MathUtils.clamp(shortSide, .55, 1.25),
      fallback[2],
    ]
  }
  if (type === 'toilet') {
    // Toilet ngược lại: cạnh ngắn là bề ngang, cạnh dài là chiều từ két nước
    // đến đầu bệ. Nhờ đó model bám đúng footprint 140 x 79 px trong JSON.
    return [
      THREE.MathUtils.clamp(shortSide, .38, .75),
      THREE.MathUtils.clamp(longSide, .55, 1.05),
      fallback[2],
    ]
  }
  return fallback
}

function sourceFurnitureTransform(furniture, floor, scale) {
  const [sourceX, sourceY] = point(furniture.position)
  const position = new THREE.Vector2(Number(sourceX) * scale, -Number(sourceY) * scale)
  const rawAngle = furniture.angle
  const sourceAngle = Number(rawAngle)
  const hasSourceAngle = rawAngle !== undefined && rawAngle !== null && rawAngle !== '' && Number.isFinite(sourceAngle)
  const widthPixels = Math.abs(Number(furniture.width_pixels ?? furniture.width ?? 0))
  const heightPixels = Math.abs(Number(furniture.height_pixels ?? furniture.depth_pixels ?? furniture.height ?? 0))
  const type = String(furniture.type ?? '').trim().toLowerCase()
  // Phân hệ nhận diện đôi khi chỉ trả về hộp bao mà không có `angle`. Khi đó cạnh
  // dài của hộp bao cho biết trục chính của đồ vật: ngang = 0°, dọc = 90°.
  const longAxisIsLocalY = type === 'bed' || type === 'toilet'
  let rotation = hasSourceAngle
    ? radians(sourceAngle)
    : (longAxisIsLocalY
        // Giường và toilet có trục dài là +Y cục bộ. Khi bbox dài theo Y ảnh
        // thì không xoay; chỉ xoay 90° nếu cạnh dài của bbox nằm theo X ảnh.
        ? (widthPixels > heightPixels * 1.08 ? -Math.PI / 2 : 0)
        : (heightPixels > widthPixels * 1.08 ? -Math.PI / 2 : 0))
  const directionalTypes = new Set(['bed', 'sofa', 'chair', 'wardrobe', 'toilet'])
  let localBack = new THREE.Vector2(-Math.sin(rotation), Math.cos(rotation))
  const bboxIsNearlySquare = widthPixels > 0 && heightPixels > 0
    && Math.max(widthPixels, heightPixels) / Math.min(widthPixels, heightPixels) < 1.15
  let nearestWall = directionalTypes.has(type)
    ? nearestWallPoint(floor, position.x, position.y, scale, bboxIsNearlySquare ? null : localBack)
    : null

  if (nearestWall && nearestWall.distance < 1.5) {
    const towardWall = nearestWall.point.clone().sub(position)
    if (towardWall.lengthSq() > 1e-8) {
      towardWall.normalize()
      if (!hasSourceAngle && bboxIsNearlySquare) {
        // Hộp bao gần vuông (thường gặp ở ghế/sofa đơn) không cho biết trục quay.
        // Khi đó xoay theo bội 90° gần nhất để lưng vật thể tựa vào tường.
        rotation = Math.round(Math.atan2(-towardWall.x, towardWall.y) / (Math.PI / 2)) * (Math.PI / 2)
        localBack = new THREE.Vector2(-Math.sin(rotation), Math.cos(rotation))
      }
      // Mặt sau của các model nằm về +Y cục bộ. So sánh hai chiều cùng trục và
      // chọn chiều làm mặt sau hướng về bức tường gần nhất.
      if (localBack.dot(towardWall) < 0) rotation += Math.PI

      // Tâm nhận diện có thể nằm quá sát mép tường. Dịch nhẹ vào phòng theo đúng
      // chiều sâu model để toàn bộ thân đồ vật không còn xuyên qua tường.
      const depth = sourceFurnitureSize(furniture, type, scale)[1]
      const requiredClearance = depth / 2 + .035
      if (nearestWall.distance < requiredClearance) {
        position.addScaledVector(towardWall, -(requiredClearance - nearestWall.distance))
      }
    }
  }

  return { position, rotation, size: sourceFurnitureSize(furniture, type, scale) }
}

function polygonShape(polygon, scale, holes = []) {
  const shape = new THREE.Shape()
  polygon.map(point).forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x * scale, -y * scale)
    else shape.lineTo(x * scale, -y * scale)
  })
  shape.closePath()
  holes.forEach((hole) => {
    if (!Array.isArray(hole) || hole.length < 3) return
    const path = new THREE.Path()
    hole.map(point).forEach(([x, y], index) => {
      if (index === 0) path.moveTo(x * scale, -y * scale)
      else path.lineTo(x * scale, -y * scale)
    })
    path.closePath()
    shape.holes.push(path)
  })
  return shape
}

function addPolygon(parent, polygon, scale, z, depth, color, holes = [], materialOptions = {}) {
  if (!Array.isArray(polygon) || polygon.length < 3) return
  const geometry = new THREE.ExtrudeGeometry(polygonShape(polygon, scale, holes), { depth, bevelEnabled: false, curveSegments: 1 })
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...materialOptions }))
  mesh.position.z = z
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function boundsOfPolygon(polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return null
  const points = polygon.map(point).filter(([x, y]) => Number.isFinite(Number(x)) && Number.isFinite(Number(y)))
  if (points.length < 3) return null
  const xs = points.map(([x]) => Number(x))
  const ys = points.map(([, y]) => Number(y))
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

function staircaseOpeningBounds(floor, nextFloor) {
  // Lỗ trên sàn tầng đích là nguồn đáng tin nhất vì đó chính là chỗ cầu thang đi lên.
  const holes = [
    ...(nextFloor?.slab?.holes ?? []),
    ...(floor?.ceiling?.holes ?? []),
    ...(floor?.slab?.holes ?? []),
  ]
  const candidates = holes.map(boundsOfPolygon).filter(Boolean)
  if (!candidates.length) {
    const fallback = floor.staircase ?? floor.staircase_bbox ?? floor.raw_staircase_bbox
    return Array.isArray(fallback) && fallback.length >= 4 ? fallback.slice(0, 4).map(Number) : null
  }

  const target = floor.staircase ?? floor.staircase_bbox ?? floor.raw_staircase_bbox
  if (!Array.isArray(target) || target.length < 4) return candidates[0]
  const targetX = (Number(target[0]) + Number(target[2])) / 2
  const targetY = (Number(target[1]) + Number(target[3])) / 2
  return candidates.sort((a, b) => {
    const distanceA = Math.hypot((a[0] + a[2]) / 2 - targetX, (a[1] + a[3]) / 2 - targetY)
    const distanceB = Math.hypot((b[0] + b[2]) / 2 - targetX, (b[1] + b[3]) / 2 - targetY)
    return distanceA - distanceB
  })[0]
}

function staircaseOpenSide(floor, nextFloor, bounds) {
  const [x1, y1, x2, y2] = bounds
  const horizontalRun = Math.abs(x2 - x1) >= Math.abs(y2 - y1)
  const centerX = (x1 + x2) / 2
  const centerY = (y1 + y2) / 2
  const negativeEnd = horizontalRun ? [Math.min(x1, x2), centerY] : [centerX, Math.min(y1, y2)]
  const positiveEnd = horizontalRun ? [Math.max(x1, x2), centerY] : [centerX, Math.max(y1, y2)]
  const openings = [...(floor?.doors ?? []), ...(nextFloor?.doors ?? [])]

  let negativeDistance = Infinity
  let positiveDistance = Infinity
  openings.forEach((opening) => {
    const [startX, startY] = point(opening.gap_start ?? opening.position)
    const [endX, endY] = point(opening.gap_end ?? opening.position)
    const openingX = (startX + endX) / 2
    const openingY = (startY + endY) / 2
    negativeDistance = Math.min(negativeDistance, Math.hypot(openingX - negativeEnd[0], openingY - negativeEnd[1]))
    positiveDistance = Math.min(positiveDistance, Math.hypot(openingX - positiveEnd[0], openingY - positiveEnd[1]))
  })

  // Chọn đầu bậc cao nhất gần khoảng mở/cửa nhất.
  return positiveDistance < negativeDistance ? 1 : -1
}

function staircaseWallClippingPlanes(bounds, scale) {
  if (!Array.isArray(bounds) || bounds.length < 4) return []
  const [x1, y1, x2, y2] = bounds.map(Number)
  if (![x1, y1, x2, y2].every(Number.isFinite)) return []

  // Chỉ cắt 80% vùng giữa giếng thang. Phần viền 10% mỗi phía được giữ lại để
  // không làm mất các đoạn tường bao nằm sát mép ô khoét.
  const cutoutScale = .8
  const sourceMinX = Math.min(x1, x2) * scale
  const sourceMaxX = Math.max(x1, x2) * scale
  const sourceMinY = Math.min(-y1, -y2) * scale
  const sourceMaxY = Math.max(-y1, -y2) * scale
  const centerX = (sourceMinX + sourceMaxX) / 2
  const centerY = (sourceMinY + sourceMaxY) / 2
  const halfWidth = (sourceMaxX - sourceMinX) * cutoutScale / 2
  const halfDepth = (sourceMaxY - sourceMinY) * cutoutScale / 2
  const minX = centerX - halfWidth
  const maxX = centerX + halfWidth
  const minY = centerY - halfDepth
  const maxY = centerY + halfDepth

  // Khi clipIntersection=true, chỉ phần nằm đồng thời bên trong cả bốn mặt phẳng
  // mới bị cắt. Nhờ vậy tường nằm ngoài giếng thang vẫn được giữ nguyên.
  return [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), minX),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -maxX),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), minY),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -maxY),
  ]
}

function addStaircase(parent, floor, nextFloor, scale, sourceBounds = null) {
  const bounds = sourceBounds ?? staircaseOpeningBounds(floor, nextFloor)
  if (!Array.isArray(bounds) || bounds.length < 4 || !nextFloor) return

  const values = bounds.slice(0, 4).map(Number)
  if (!values.every(Number.isFinite)) return

  const [x1, y1, x2, y2] = values
  const width = Math.abs(x2 - x1) * scale
  const depth = Math.abs(y2 - y1) * scale
  const baseZ = elevationOf(floor)
  const storeyHeight = elevationOf(nextFloor) - baseZ
  if (width < 1 || depth < 1 || storeyHeight <= 1.5) return

  const verticalRun = depth > width
  // Cầu thang dùng đủ kích thước ô khoét; vùng cắt tường được điều chỉnh độc lập.
  const stairFootprintScale = 1
  const openingLength = Math.max(width, depth) * stairFootprintScale
  const openingWidth = Math.min(width, depth) * stairFootprintScale
  const margin = THREE.MathUtils.clamp(openingWidth * .045, .045, .075)
  const usableWidth = openingWidth - margin * 2
  const centerGap = THREE.MathUtils.clamp(usableWidth * .065, .06, .12)
  const flightWidth = (usableWidth - centerGap) / 2
  if (flightWidth < .42) return

  const landingDepth = THREE.MathUtils.clamp(flightWidth, .55, Math.min(.95, openingLength * .36))
  const runLength = openingLength - landingDepth - margin * 2
  if (runLength < .9) return

  const detectedOpenSide = staircaseOpenSide(floor, nextFloor, values)
  // Trục Y của bản vẽ bị đảo dấu khi chuyển sang Three.js. Vì vậy ô thang chạy
  // dọc cần đảo phía, còn ô chạy ngang giữ nguyên phía đã dò từ cửa gần nhất.
  // Cách này xử lý đúng cả nha1 (ngang) và nha2 (dọc) mà không phụ thuộc tên file.
  const topEndSign = verticalRun ? -detectedOpenSide : detectedOpenSide
  const longEdge = openingLength / 2 - margin
  const topEnd = topEndSign * longEdge
  const farEnd = -topEndSign * longEdge
  const runEnd = farEnd + topEndSign * landingDepth
  const lowerDirection = -topEndSign
  const idealSteps = Math.ceil(storeyHeight / .4)
  const maximumStepsForRun = Math.max(6, Math.floor(runLength / .18))
  const stepsPerFlight = THREE.MathUtils.clamp(Math.min(idealSteps, maximumStepsForRun), 6, 11)
  const stepRun = runLength / stepsPerFlight
  const stepRise = storeyHeight / (stepsPerFlight * 2)
  const treadDepth = Math.min(stepRun * .84, .28)
  const treadThickness = .055
  const laneOffset = (flightWidth + centerGap) / 2
  const lowerLaneY = -laneOffset
  const upperLaneY = laneOffset

  const centerX = (x1 + x2) * scale / 2
  const centerY = -(y1 + y2) * scale / 2
  // Khi cạnh dài theo trục Y của ảnh, xoay trục chạy cầu thang theo -Y trong Three.js.
  const rotation = verticalRun ? -Math.PI / 2 : 0
  const stairGroup = new THREE.Group()
  const woodMaterial = new THREE.MeshStandardMaterial({ color: 0x9b5d2e, roughness: .52, metalness: .02 })
  const woodEdgeMaterial = new THREE.MeshStandardMaterial({ color: 0x71401f, roughness: .58 })
  const blackMetalMaterial = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: .34, metalness: .68 })
  const railHeight = THREE.MathUtils.clamp(storeyHeight * .23, .78, .9)
  const railThickness = .035

  const addBox = (size, position, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    stairGroup.add(mesh)
    return mesh
  }

  const addBeam = (from, to, thickness, material) => {
    const start = new THREE.Vector3(...from)
    const end = new THREE.Vector3(...to)
    const delta = end.clone().sub(start)
    const beam = addBox([delta.length(), thickness, thickness], start.clone().add(end).multiplyScalar(.5).toArray(), material)
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), delta.normalize())
    return beam
  }

  const lowerTreads = []
  const upperTreads = []
  for (let index = 0; index < stepsPerFlight; index += 1) {
    const lowerTop = (index + 1) * stepRise
    const upperTop = storeyHeight / 2 + (index + 1) * stepRise
    const lowerX = topEnd + lowerDirection * (index + .5) * stepRun
    const upperX = runEnd + topEndSign * (index + .5) * stepRun
    addBox([treadDepth, flightWidth, treadThickness], [lowerX, lowerLaneY, lowerTop - treadThickness / 2], woodMaterial)
    addBox([treadDepth, flightWidth, treadThickness], [upperX, upperLaneY, upperTop - treadThickness / 2], woodMaterial)
    lowerTreads.push({ x: lowerX, z: lowerTop })
    upperTreads.push({ x: upperX, z: upperTop })
  }

  // Chiếu nghỉ nối hai vế, nằm hoàn toàn trong đầu xa của ô khoét.
  const landingX = farEnd + topEndSign * landingDepth / 2
  addBox(
    [landingDepth, usableWidth, treadThickness * 1.15],
    [landingX, 0, storeyHeight / 2 - treadThickness * .575],
    woodMaterial,
  )

  const addFlightStructure = (treads, laneY) => {
    const first = treads[0]
    const last = treads[treads.length - 1]
    const sideInset = Math.min(.065, flightWidth * .1)
    ;[-1, 1].forEach((side) => {
      const sideY = laneY + side * (flightWidth / 2 - sideInset)
      addBeam(
        [first.x, sideY, Math.max(first.z - .16, .04)],
        [last.x, sideY, last.z - .16],
        .065,
        blackMetalMaterial,
      )

      treads.forEach((tread, index) => {
        if (index % 2 !== 0 && index !== treads.length - 1) return
        addBox(
          [railThickness, railThickness, railHeight],
          [tread.x, sideY, tread.z + railHeight / 2],
          blackMetalMaterial,
        )
      })
      addBeam(
        [first.x, sideY, first.z + railHeight],
        [last.x, sideY, last.z + railHeight],
        .06,
        woodEdgeMaterial,
      )
    })
  }

  addFlightStructure(lowerTreads, lowerLaneY)
  addFlightStructure(upperTreads, upperLaneY)

  // Lan can ở mép ngoài của chiếu nghỉ để hình dáng chữ U liền mạch và an toàn hơn.
  const landingRailX = farEnd - topEndSign * .04
  ;[-1, 0, 1].forEach((ratio) => {
    addBox(
      [railThickness, railThickness, railHeight],
      [landingRailX, ratio * (usableWidth / 2 - .04), storeyHeight / 2 + railHeight / 2],
      blackMetalMaterial,
    )
  })
  addBeam(
    [landingRailX, -usableWidth / 2 + .04, storeyHeight / 2 + railHeight],
    [landingRailX, usableWidth / 2 - .04, storeyHeight / 2 + railHeight],
    .06,
    woodEdgeMaterial,
  )

  stairGroup.position.set(centerX, centerY, baseZ)
  stairGroup.rotation.z = rotation
  stairGroup.userData = {
    staircase: true,
    switchback: true,
    floorId: String(floor.id),
    stepsPerFlight,
    width: openingWidth,
    length: openingLength,
  }
  parent.add(stairGroup)
  return stairGroup
}

function makeFurniture(item, selectable = true) {
  const spec = ITEM_SPECS[item.type] ?? ITEM_SPECS.chair
  const [w, d, h] = item.size ?? spec.size
  const group = new THREE.Group()
  group.position.fromArray(item.position)
  group.rotation.z = item.rotation ?? 0
  group.userData = { item, selectable }

  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.08, d * 1.08),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture, color: 0x000000, transparent: true, opacity: .34, depthWrite: false })
  )
  contactShadow.position.z = .003
  contactShadow.renderOrder = 1
  group.add(contactShadow)

  const addMesh = (geometry, position, color = spec.color, roughness = .62) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness }))
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  const addBox = (size, position, color = spec.color, roughness) => addMesh(new THREE.BoxGeometry(...size), position, color, roughness)
  const addCylinder = (top, bottom, height, position, color = spec.color, segments = 24) => {
    const mesh = addMesh(new THREE.CylinderGeometry(top, bottom, height, segments), position, color, .4)
    mesh.rotation.x = Math.PI / 2
    return mesh
  }

  if (item.type === 'bed') {
    addBox([w, d, h], [0, 0, h / 2])
    addBox([w - .1, d - .1, .2], [0, 0, h + .1], 0xeee9df)
    addBox([w, .08, .9], [0, d / 2 - .04, .45])
  } else if (item.type === 'sofa') {
    const fabric = 0x526f8a
    const dark = 0x263442
    const armWidth = THREE.MathUtils.clamp(w * .1, .09, .2)
    const backDepth = THREE.MathUtils.clamp(d * .2, .1, .18)
    const innerWidth = Math.max(w - armWidth * 2 - .05, .25)
    const cushionDepth = Math.max(d - backDepth - .12, .28)
    const cushionGap = Math.min(.045, innerWidth * .04)
    const cushionWidth = Math.max((innerWidth - cushionGap) / 2, .1)
    const cushionOffset = (cushionWidth + cushionGap) / 2
    addBox([Math.max(w - armWidth, .3), Math.max(d - .1, .3), .18], [0, 0, .28], dark)
    addBox([w, backDepth, .76], [0, d / 2 - backDepth / 2, .55], fabric)
    addBox([armWidth, d, .62], [-w / 2 + armWidth / 2, 0, .42], fabric)
    addBox([armWidth, d, .62], [w / 2 - armWidth / 2, 0, .42], fabric)
    addBox([cushionWidth, cushionDepth, .18], [-cushionOffset, -backDepth / 3, .49], 0x6687a3, .8)
    addBox([cushionWidth, cushionDepth, .18], [cushionOffset, -backDepth / 3, .49], 0x6687a3, .8)
    addBox([cushionWidth, backDepth * .9, .46], [-cushionOffset, d / 2 - backDepth * 1.05, .72], 0x60809b, .8)
    addBox([cushionWidth, backDepth * .9, .46], [cushionOffset, d / 2 - backDepth * 1.05, .72], 0x60809b, .8)
    ;[-1, 1].forEach((sx) => [-1, 1].forEach((sy) => addBox([.07, .07, .12], [sx * (w / 2 - armWidth), sy * (d / 2 - .12), .06], 0x33271f)))
  } else if (item.type === 'table') {
    addBox([w, d, .09], [0, 0, .76], 0x94643b, .42)
    addBox([w - .12, .08, .12], [0, d / 2 - .09, .66], 0x684329)
    addBox([w - .12, .08, .12], [0, -d / 2 + .09, .66], 0x684329)
    ;[-1, 1].forEach((sx) => [-1, 1].forEach((sy) => addBox([.09, .09, .7], [sx * (w / 2 - .1), sy * (d / 2 - .1), .35], 0x684329)))
  } else if (item.type === 'chair') {
    addBox([w, d, .09], [0, 0, .48], 0x855936, .48)
    ;[-1, 1].forEach((sx) => [-1, 1].forEach((sy) => addBox([.055, .055, .45], [sx * (w / 2 - .07), sy * (d / 2 - .07), .225], 0x5f3c25)))
    addBox([.055, .055, .83], [-w / 2 + .07, d / 2 - .06, .585], 0x5f3c25)
    addBox([.055, .055, .83], [w / 2 - .07, d / 2 - .06, .585], 0x5f3c25)
    addBox([w - .1, .065, .26], [0, d / 2 - .06, .84], 0x855936, .5)
  } else if (item.type === 'wardrobe') {
    addBox([w, d, h], [0, 0, h / 2], 0x6a4933, .5)
    addBox([w + .06, d + .04, .08], [0, 0, h + .04], 0x4e3325)
    addBox([w + .04, d + .02, .1], [0, 0, .05], 0x4e3325)
    addBox([w / 2 - .045, .035, h - .2], [-w / 4, -d / 2 - .02, h / 2 + .02], 0x805b40, .42)
    addBox([w / 2 - .045, .035, h - .2], [w / 4, -d / 2 - .02, h / 2 + .02], 0x805b40, .42)
    addCylinder(.018, .018, .18, [-.055, -d / 2 - .055, h / 2], 0xd7b46a, 12)
    addCylinder(.018, .018, .18, [.055, -d / 2 - .055, h / 2], 0xd7b46a, 12)
  } else if (item.type === 'toilet') {
    const ceramic = 0xf4f7f8
    const sx = w / ITEM_SPECS.toilet.size[0]
    const sy = d / ITEM_SPECS.toilet.size[1]
    const base = addCylinder(.22, .16, .38, [0, .04 * sy, .19], ceramic, 32)
    base.scale.x = sx
    base.scale.y = sy
    const bowl = addMesh(new THREE.SphereGeometry(1, 32, 18), [0, -.13 * sy, .43], ceramic, .25)
    bowl.scale.set(.34 * sx, .43 * sy, .2)
    const water = addMesh(new THREE.CircleGeometry(.19, 32), [0, -.17 * sy, .555], 0x8fc8db, .18)
    water.scale.set(sx, 1.35 * sy, 1)
    const rim = addMesh(new THREE.TorusGeometry(.245, .038, 12, 32), [0, -.14 * sy, .57], ceramic, .2)
    rim.scale.set(sx, 1.32 * sy, 1)
    addBox([.52 * sx, .24 * sy, .64], [0, .3 * sy, .48], ceramic, .24)
    addBox([.56 * sx, .28 * sy, .055], [0, .3 * sy, .825], 0xffffff, .2)
    addCylinder(.025, .025, .025, [.14 * sx, .3 * sy, .865], 0xb9c2c7, 16)
  } else {
    addBox([w, d, h], [0, 0, h / 2])
  }
  return group
}

function rebuildPlacementPreview() {
  clearGroup(previewGroup)
  placementPreview = null
  previewPositionValid = false
  if (!state.data || !state.placeMode || !activeFloor()) return

  const item = {
    id: 'placement-preview',
    type: state.itemType,
    floorId: state.activeFloor,
    position: [0, 0, elevationOf(activeFloor())],
    rotation: state.previewRotation,
  }
  placementPreview = makeFurniture(item, false)
  placementPreview.userData.preview = true
  placementPreview.traverse((child) => {
    if (!child.material) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    const previewMaterials = materials.map((material) => {
      const clone = material.clone()
      clone.transparent = true
      clone.opacity = Math.min(clone.opacity, .52)
      clone.depthWrite = false
      clone.depthTest = false
      if (clone.emissive) clone.emissive.setHex(0x174b86)
      return clone
    })
    child.material = Array.isArray(child.material) ? previewMaterials : previewMaterials[0]
    child.renderOrder = 20
  })
  placementPreview.visible = false
  previewGroup.add(placementPreview)
}

function updatePlacementPreview() {
  if (!placementPreview || !state.placeMode || !activeFloor()) {
    previewPositionValid = false
    if (placementPreview) placementPreview.visible = false
    return false
  }

  if (state.walkMode) pointer.set(0, 0)
  raycaster.setFromCamera(pointer, camera)
  const floorGroup = modelGroup.children.find((group) => String(group.userData.floorId) === String(state.activeFloor))
  const surfaces = []
  floorGroup?.traverse((object) => {
    if (object.isMesh && object.userData.placementSurface) surfaces.push(object)
  })
  const surfaceHit = raycaster.intersectObjects(surfaces, false).find((hit) => {
    if (!hit.face) return true
    const worldNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
    return worldNormal.z > .55
  })

  let hit = false
  if (surfaceHit) {
    previewPosition.copy(surfaceHit.point)
    hit = true
  } else if (!surfaces.length) {
    // Chỉ dùng mặt phẳng cao độ làm fallback cho tầng không có slab.
    placementPlane.constant = -elevationOf(activeFloor())
    hit = Boolean(raycaster.ray.intersectPlane(placementPlane, previewPosition))
  }

  const withinReach = hit && (!state.walkMode || previewPosition.distanceTo(camera.position) <= 12)
  previewPositionValid = Boolean(withinReach)
  placementPreview.visible = previewPositionValid
  if (previewPositionValid) {
    placementPreview.position.copy(previewPosition)
    placementPreview.rotation.z = state.previewRotation
  }
  return previewPositionValid
}

function setPlaceMode(enabled) {
  state.placeMode = Boolean(enabled && state.data)
  if (state.placeMode) {
    state.previewRotation = 0
    selectObject(null)
    rebuildPlacementPreview()
    updatePlacementPreview()
  } else {
    clearGroup(previewGroup)
    placementPreview = null
    previewPositionValid = false
  }
  updateUi()
}

function rotatePlacementPreview(delta = Math.PI / 12) {
  if (!state.placeMode || !placementPreview) return false
  state.previewRotation += delta
  placementPreview.rotation.z = state.previewRotation
  placementPreview.userData.item.rotation = state.previewRotation
  return true
}

function openingMetrics(opening, floor, scale) {
  const [fallbackX, fallbackY] = point(opening.position)
  const [startX, startY] = point(opening.gap_start ?? opening.position)
  const [endX, endY] = point(opening.gap_end ?? opening.position)
  const gapPixels = Math.hypot(endX - startX, endY - startY)
  const px = gapPixels > 1 ? (startX + endX) / 2 : fallbackX
  const py = gapPixels > 1 ? (startY + endY) / 2 : fallbackY
  const [rawWidth, rawHeight] = String(opening.size_text ?? '900X2200').toUpperCase().split('X').map(Number)
  const isWindow = opening.type === 'window'
  const designWidth = (rawWidth || (isWindow ? 1200 : 900)) / 1000
  const measuredWidth = gapPixels * scale
  // Không để khung/cánh vượt khỏi chính khe tường, kể cả khi scale hoặc OCR chưa hoàn hảo.
  const width = measuredWidth > .05 ? Math.min(designWidth, measuredWidth) : designWidth
  const designHeight = (rawHeight || (isWindow ? 1200 : 2200)) / 1000
  const rawSill = Number(opening.sill_mm ?? 0)
  const wallHeight = Number(floor.height ?? 3000) / 1000
  let requestedSill = rawSill > 0 ? rawSill / 1000 : .9
  // OCR đôi khi đọc 810 thành 81000; hạ từng bậc thập phân trước khi kẹp theo chiều cao tầng.
  while (requestedSill > wallHeight && requestedSill >= 10) requestedSill /= 10
  const sill = isWindow ? Math.min(requestedSill, Math.max(wallHeight - .1, 0)) : 0
  const height = Math.min(designHeight, Math.max(wallHeight - sill, .1))
  const thickness = Math.min(Math.max(Number(opening.thickness ?? 120) * scale, .08), .35)
  const angle = gapPixels > 1 ? Math.atan2(-(endY - startY), endX - startX) : (opening.orientation === 'V' ? Math.PI / 2 : 0)
  return { px, py, startX, startY, endX, endY, gapPixels, width, height, sill, thickness, angle, isWindow }
}

function addOpeningBridge(parent, opening, floor, scale) {
  if (!(opening.wall_ids ?? []).length) return
  const metrics = openingMetrics(opening, floor, scale)
  const bridgeWidth = metrics.gapPixels * scale
  if (bridgeWidth < .05) return

  const firstWallId = String(opening.wall_ids[0])
  const sourceWall = (floor.walls ?? []).find((wall) => String(wall.id) === firstWallId)
  const wallHeight = Number(sourceWall?.height ?? floor.height ?? 3000) / 1000
  const openingWidth = Math.min(metrics.width, bridgeWidth)
  const openingHeight = Math.min(metrics.height, Math.max(wallHeight - metrics.sill, 0))
  const sideWidth = Math.max((bridgeWidth - openingWidth) / 2, 0)
  const topHeight = Math.max(wallHeight - metrics.sill - openingHeight, 0)
  const material = new THREE.MeshStandardMaterial({ color: 0xd1b98a, roughness: .78 })
  const group = new THREE.Group()
  group.position.set(metrics.px * scale, -metrics.py * scale, elevationOf(floor))
  group.rotation.z = metrics.angle
  group.userData.kind = 'wall-bridge'

  const addPart = (width, height, x, z) => {
    if (width < .005 || height < .005) return
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, metrics.thickness, height), material)
    mesh.position.set(x, 0, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }

  addPart(sideWidth, wallHeight, -(openingWidth + sideWidth) / 2, wallHeight / 2)
  addPart(sideWidth, wallHeight, (openingWidth + sideWidth) / 2, wallHeight / 2)
  addPart(openingWidth, metrics.sill, 0, metrics.sill / 2)
  addPart(openingWidth, topHeight, 0, metrics.sill + openingHeight + topHeight / 2)
  parent.add(group)
}

function addOpening(parent, opening, floor, scale) {
  const { px, py, width, height, sill, thickness, angle, isWindow } = openingMetrics(opening, floor, scale)
  const group = new THREE.Group()
  group.position.set(px * scale, -py * scale, elevationOf(floor) + sill)
  group.rotation.z = angle
  group.userData.kind = isWindow ? 'window' : 'door'

  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: .45, metalness: .05 })
  const panelMaterial = isWindow
    ? new THREE.MeshPhysicalMaterial({ color: 0x9edcf4, transparent: true, opacity: .38, roughness: .08, transmission: .35, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ color: 0x75451f, roughness: .5 })
  const frame = Math.min(.06, width * .07)
  const addPart = (size, position, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
    mesh.position.set(...position)
    mesh.castShadow = true
    group.add(mesh)
  }
  addPart([frame, thickness, height], [-width / 2 + frame / 2, 0, height / 2], frameMaterial)
  addPart([frame, thickness, height], [width / 2 - frame / 2, 0, height / 2], frameMaterial)
  addPart([width, thickness, frame], [0, 0, height - frame / 2], frameMaterial)
  if (isWindow) {
    addPart([width - frame * 2, .025, height - frame * 2], [0, 0, height / 2], panelMaterial)
    addPart([width - frame * 2, thickness, frame], [0, 0, frame / 2], frameMaterial)
    addPart([frame, thickness, height - frame * 2], [0, 0, height / 2], frameMaterial)
  } else {
    // Cánh cửa mỏng, nằm đúng theo khe tường; không còn là một khối hộp dày chắn phòng.
    addPart([width - frame * 2, .045, height - frame], [0, 0, (height - frame) / 2], panelMaterial)
  }
  parent.add(group)
}

function clearGroup(group) {
  while (group.children.length) {
    const object = group.children.pop()
    object.traverse((child) => {
      child.geometry?.dispose()
      if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose())
      else child.material?.dispose()
    })
  }
}

function createGrassTexture(repeatX, repeatY) {
  const side = 128
  const pixels = new Uint8Array(side * side * 4)
  let seed = 1337
  for (let index = 0; index < side * side; index += 1) {
    seed = (seed * 16807) % 2147483647
    const noise = (seed / 2147483647 - .5) * 24
    pixels[index * 4] = 72 + noise
    pixels[index * 4 + 1] = 124 + noise
    pixels[index * 4 + 2] = 55 + noise * .55
    pixels[index * 4 + 3] = 255
  }
  const texture = new THREE.DataTexture(pixels, side, side, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeatX, repeatY)
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8)
  texture.needsUpdate = true
  return texture
}

function buildLandscape() {
  clearGroup(landscapeGroup)
  const box = new THREE.Box3().setFromObject(modelGroup)
  if (box.isEmpty()) return
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const maxSide = Math.max(size.x, size.y)
  const margin = THREE.MathUtils.clamp(maxSide * .25, 2.5, 8)
  const lawnWidth = Math.max(size.x + margin * 2, 6)
  const lawnDepth = Math.max(size.y + margin * 2, 6)
  const groundZ = box.min.z - .025

  // Chỉ giữ thảm cỏ nhận bóng; toàn bộ model cây và bồn đất đã được loại bỏ.
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(lawnWidth, lawnDepth),
    new THREE.MeshStandardMaterial({ map: createGrassTexture(lawnWidth * 1.4, lawnDepth * 1.4), color: 0x86aa65, roughness: 1, metalness: 0 })
  )
  lawn.position.set(center.x, center.y, groundZ)
  lawn.receiveShadow = true
  lawn.userData.lawn = true
  landscapeGroup.add(lawn)

  const shadowExtent = Math.max(lawnWidth, lawnDepth, size.z) * 1.15
  const lightTarget = new THREE.Vector3(center.x, center.y, groundZ)
  sun.target.position.copy(lightTarget)
  sun.position.copy(lightTarget).addScaledVector(sunDirection, shadowExtent * 2.6)
  sun.shadow.camera.left = -shadowExtent
  sun.shadow.camera.right = shadowExtent
  sun.shadow.camera.top = shadowExtent
  sun.shadow.camera.bottom = -shadowExtent
  sun.shadow.camera.near = .1
  sun.shadow.camera.far = shadowExtent * 6
  sun.shadow.camera.updateProjectionMatrix()
}

function updateRenderEnvironment() {
  scene.background = state.renderMode ? skyTexture : editorBackground
  ambient.intensity = state.renderMode ? .38 : 1.4
  sun.intensity = state.renderMode ? 4.25 : 2.2
  scene.environmentIntensity = state.renderMode ? .55 : 1
  renderer.toneMappingExposure = state.renderMode ? 1.12 : 1.05
  sun.shadow.needsUpdate = true
}

function buildModel(data) {
  clearGroup(modelGroup)
  const declaredScales = data.floors
    .map((floor) => Number(floor.scale_mm_px))
    .filter((value) => Number.isFinite(value) && value > 0)
  const inferredScales = data.floors
    .map(inferredScaleMmPx)
    .filter((value) => Number.isFinite(value) && value > 0)
  // Các tầng dùng chung hệ tọa độ ảnh phải dùng chung một tỷ lệ. Nếu mỗi tầng tự
  // suy ra từ một cửa khác nhau, sàn/tường/lỗ cầu thang sẽ lệch dần khi xếp chồng.
  state.modelScaleMmPx = median(declaredScales.length ? declaredScales : inferredScales) ?? 2.56
  data.floors.forEach((floor) => {
    const floorGroup = new THREE.Group()
    floorGroup.userData.floorId = String(floor.id)
    const scale = scaleOf(floor)
    const z = elevationOf(floor)
    const rawSlabDepth = Number(floor.slab?.thickness ?? 150) / 1000
    // Mái trong JSON có thể mang thickness = 0. Three.js cần một độ dày thật để có mặt trên/cạnh và nhận bóng.
    const slabDepth = floor.slab?.polygon ? Math.max(rawSlabDepth, String(floor.id).toUpperCase() === 'MAI' ? .18 : .02) : 0
    if (floor.slab?.polygon) {
      // Lỗ cầu thang chỉ thuộc các sàn trung gian; trên MAI phải đóng kín thành nóc.
      const slabHoles = String(floor.id).toUpperCase() === 'MAI' ? [] : (floor.slab.holes ?? [])
      const slabMesh = addPolygon(floorGroup, floor.slab.polygon, scale, z - slabDepth, slabDepth, 0xa8afb9, slabHoles)
      if (slabMesh) {
        slabMesh.userData.placementSurface = true
        slabMesh.userData.floorId = String(floor.id)
      }
    }

    // JSON hiện dùng `ceiling`; vẫn nhận thêm `ceilings`/`cells` để tương thích dữ liệu cũ.
    // Trần là một lớp hoàn thiện mỏng nằm dưới cao độ trần, tránh trùng mặt với sàn tầng kế tiếp.
    const ceiling = floor.ceiling ?? floor.ceilings ?? floor.cells
    if (ceiling?.polygon && String(floor.id).toUpperCase() !== 'MAI') {
      const fallbackCeilingElevation = Number(floor.elevation ?? 0) + Number(floor.height ?? 3000)
      const ceilingElevation = Number(ceiling.elevation ?? fallbackCeilingElevation) / 1000
      const sourceDepth = Number(ceiling.thickness ?? 30) / 1000
      const ceilingDepth = Math.min(Math.max(sourceDepth, .025), .05)
      addPolygon(
        floorGroup,
        ceiling.polygon,
        scale,
        ceilingElevation - ceilingDepth - .004,
        ceilingDepth,
        0xf1eee6,
        ceiling.holes ?? [],
      )
    }

    const nextFloor = data.floors
      .filter((candidate) => elevationOf(candidate) > z && Number(candidate.height ?? 0) > 0 && !/^(MAI|ROOF)$/i.test(String(candidate.id)))
      .sort((a, b) => elevationOf(a) - elevationOf(b))[0]
    const stairBounds = nextFloor ? staircaseOpeningBounds(floor, nextFloor) : null
    const wallClippingPlanes = staircaseWallClippingPlanes(stairBounds, scale)
    const stairwellWallMaterial = wallClippingPlanes.length
      ? { clippingPlanes: wallClippingPlanes, clipIntersection: true, clipShadows: true }
      : {}
    ;(floor.walls ?? []).forEach((wall) => addPolygon(
      floorGroup,
      wall.polygon,
      scale,
      z,
      Number(wall.height ?? floor.height ?? 3000) / 1000,
      0xd1b98a,
      [],
      stairwellWallMaterial,
    ))
    // Giống Blender: nối kín khe giữa hai mút tường, sau đó chỉ chừa đúng lỗ cửa/cửa sổ.
    ;(floor.doors ?? []).forEach((opening) => addOpeningBridge(floorGroup, opening, floor, scale))
    ;(floor.doors ?? []).forEach((opening) => addOpening(floorGroup, opening, floor, scale))
    ;(floor.furniture ?? []).forEach((furniture, index) => {
      const sourceType = String(furniture.type ?? '').trim().toLowerCase()
      const type = SUPPORTED_FURNITURE_TYPES.has(sourceType) ? sourceType : 'chair'
      const transform = sourceFurnitureTransform({ ...furniture, type }, floor, scale)
      const object = makeFurniture({
        id: `source-${floor.id}-${index}`,
        type,
        position: [transform.position.x, transform.position.y, z],
        rotation: transform.rotation,
        size: transform.size,
      }, false)
      floorGroup.add(object)
    })
    modelGroup.add(floorGroup)
    if (nextFloor) {
      const connector = new THREE.Group()
      connector.userData = {
        staircaseConnector: true,
        floorIds: [String(floor.id), String(nextFloor.id)],
      }
      addStaircase(connector, floor, nextFloor, scale, stairBounds)
      if (connector.children.length) modelGroup.add(connector)
    }
  })
  buildLandscape()
  updateFloorVisibility()
  frameModel()
}

function frameModel() {
  const target = state.viewMode === 'all'
    ? modelGroup
    : modelGroup.children.find((group) => group.userData.floorId === state.activeFloor) ?? modelGroup
  const box = new THREE.Box3().setFromObject(target)
  if (box.isEmpty()) return
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const distance = Math.max(Math.max(size.x, size.y) * .76, size.z * 1.45, 2.5)
  controls.target.copy(center)
  camera.position.set(center.x + distance, center.y - distance, center.z + distance * .7)
  camera.near = Math.max(distance / 1000, .02)
  camera.far = Math.max(distance * 20, 500)
  camera.updateProjectionMatrix()
  controls.update()
}

function goHome() {
  if (!state.data) return
  if (state.walkMode) {
    heldKeys.clear()
    camera.position.copy(walkStartPosition)
    walkYaw = walkStartYaw
    walkPitch = walkStartPitch
    updateWalkCamera()
    if (document.pointerLockElement !== renderer.domElement) renderer.domElement.requestPointerLock?.()
    return
  }
  frameModel()
  updateUi()
}

function restorePlaced(data) {
  clearGroup(placedGroup)
  state.placed = (data.placed_furniture ?? []).map((item, index) => ({
    id: item.id ?? `restored-${index}`,
    type: ({ 'Giường': 'bed', 'Sofa': 'sofa', 'Bàn': 'table', 'Ghế': 'chair', 'Tủ': 'wardrobe', 'Toilet': 'toilet' })[item.type] ?? item.type ?? 'chair',
    floorId: String(item.floor_id ?? data.floors[0].id),
    position: [Number(item.x ?? 0), Number(item.y ?? 0), Number(item.z ?? 0)],
    rotation: Number(item.angle ?? 0),
  }))
  state.placed.forEach((item) => placedGroup.add(makeFurniture(item)))
  updateFloorVisibility()
}

function updateFloorVisibility() {
  modelGroup.children.forEach((group) => {
    group.visible = state.viewMode === 'all'
      || (group.userData.staircaseConnector
        ? group.userData.floorIds.includes(state.activeFloor)
        : group.userData.floorId === state.activeFloor)
  })
  placedGroup.children.forEach((object) => {
    object.visible = state.viewMode === 'all' || String(object.userData.item?.floorId) === state.activeFloor
  })
}

function updateUi() {
  el('place-button').disabled = !state.data
  el('download-button').disabled = !state.data
  el('home-button').disabled = !state.data
  el('place-button').textContent = state.placeMode ? 'Đang xây (F): R xoay · click/E đặt' : 'Bật chế độ xây (F)'
  el('walk-button').textContent = state.walkMode ? 'Đi bộ WASD (Bật · M để tắt)' : 'Đi bộ WASD (M)'
  el('render-button').textContent = state.renderMode ? 'Render  (Bật)' : 'Render  (Tắt)'
  el('crosshair').hidden = !state.walkMode
  el('crosshair')?.classList.toggle('placing', state.walkMode && state.placeMode)
  const hasSelection = Boolean(state.selected)
  ;['rotate-left', 'rotate-right', 'delete-button'].forEach((id) => { el(id).disabled = !hasSelection })
  el('selected-info').hidden = !hasSelection
  if (hasSelection) el('selected-info').textContent = `Đang chọn: ${ITEM_SPECS[state.selected.userData.item.type]?.label ?? state.selected.userData.item.type}`
  el('status').textContent = state.data
    ? (state.placeMode
        ? `Mẫu ${ITEM_SPECS[state.itemType]?.label ?? state.itemType} · R xoay 15° · click/E để đặt`
        : `${state.data.floors.length} tầng · ${state.placed.length} đồ đã đặt`)
    : 'Chọn building.json để bắt đầu'
}

function selectObject(object) {
  if (state.selected) state.selected.traverse((child) => child.material?.emissive?.setHex(state.selected === state.aimed ? 0x5b2600 : 0x000000))
  state.selected = object
  if (object) object.traverse((child) => child.material?.emissive?.setHex(0x174b86))
  updateUi()
}

function placedRootFromHit(hit) {
  let current = hit?.object
  while (current && current.parent !== placedGroup) current = current.parent
  return current?.userData.selectable ? current : null
}

function objectAtCrosshair() {
  pointer.set(0, 0)
  raycaster.setFromCamera(pointer, camera)
  for (const hit of raycaster.intersectObjects(placedGroup.children, true)) {
    const root = placedRootFromHit(hit)
    if (root && String(root.userData.item.floorId) === String(state.activeFloor)) return root
  }
  return null
}

function updateAimedObject() {
  const next = state.walkMode ? objectAtCrosshair() : null
  if (next !== state.aimed) {
    if (state.aimed && state.aimed !== state.selected) state.aimed.traverse((child) => child.material?.emissive?.setHex(0x000000))
    state.aimed = next
    if (next && next !== state.selected) next.traverse((child) => child.material?.emissive?.setHex(0x5b2600))
  }
  el('crosshair')?.classList.toggle('targeting', Boolean(next))
}

function deletePlacedObject(object = state.selected) {
  if (!object) return false
  const id = object.userData.item.id
  if (state.selected === object) state.selected = null
  if (state.aimed === object) state.aimed = null
  placedGroup.remove(object)
  state.placed = state.placed.filter((item) => item.id !== id)
  updateUi()
  return true
}

function addPlacedAt(position) {
  const item = {
    id: `placed-${crypto.randomUUID?.() ?? Date.now()}`,
    type: state.itemType,
    floorId: state.activeFloor,
    position: [position.x, position.y, position.z],
    rotation: state.previewRotation,
  }
  state.placed.push(item)
  const object = makeFurniture(item)
  placedGroup.add(object)
  selectObject(object)
}

function canvasPointer(event) {
  const rect = renderer.domElement.getBoundingClientRect()
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
  raycaster.setFromCamera(pointer, camera)
}

function placeFromWalkView() {
  if (!state.placeMode || !activeFloor()) return false
  if (!updatePlacementPreview()) {
    el('status').textContent = state.walkMode ? 'Hãy nhìn xuống sàn trong phạm vi 12 m' : 'Đưa chuột vào vị trí muốn đặt'
    return false
  }
  addPlacedAt(previewPosition)
  return true
}

renderer.domElement.addEventListener('pointerdown', (event) => { pointerStart = [event.clientX, event.clientY] })
renderer.domElement.addEventListener('pointermove', (event) => {
  if (state.walkMode || !state.placeMode) return
  canvasPointer(event)
  updatePlacementPreview()
})
renderer.domElement.addEventListener('pointerleave', () => {
  if (!state.walkMode && placementPreview) {
    placementPreview.visible = false
    previewPositionValid = false
  }
})
renderer.domElement.addEventListener('pointerup', (event) => {
  if (state.walkMode) {
    if (document.pointerLockElement !== renderer.domElement) {
      renderer.domElement.requestPointerLock?.()
      return
    }
    if (state.placeMode) placeFromWalkView()
    else selectObject(objectAtCrosshair())
    return
  }
  if (!pointerStart || Math.hypot(event.clientX - pointerStart[0], event.clientY - pointerStart[1]) > 5) return
  canvasPointer(event)
  if (state.placeMode && activeFloor()) {
    updatePlacementPreview()
    placeFromWalkView()
    return
  }
  const selectable = raycaster.intersectObjects(placedGroup.children, true).map(placedRootFromHit).find(Boolean)
  if (selectable) return selectObject(selectable)
  selectObject(null)
})

el('file-input').addEventListener('change', async (event) => {
  const file = event.target.files?.[0]
  if (!file) return
  try {
    const data = JSON.parse(await file.text())
    if (!Array.isArray(data.floors) || !data.floors.length) throw new Error("JSON thiếu danh sách 'floors'")
    state.data = data
    state.activeFloor = String(data.floors[0].id)
    const floorSelect = el('floor-select')
    floorSelect.innerHTML = data.floors.map((floor) => `<option value="${String(floor.id)}">${String(floor.id)}</option>`).join('')
    floorSelect.disabled = false
    setPlaceMode(false)
    buildModel(data)
    restorePlaced(data)
    selectObject(null)
    updateUi()
  } catch (error) {
    alert(`Không đọc được JSON: ${error.message}`)
  }
})

el('floor-select').addEventListener('change', (event) => {
  state.activeFloor = event.target.value
  updateFloorVisibility()
  frameModel()
  if (state.placeMode) {
    rebuildPlacementPreview()
    updatePlacementPreview()
  }
})
el('view-select').addEventListener('change', (event) => {
  state.viewMode = event.target.value
  updateFloorVisibility()
  frameModel()
})
el('item-select').addEventListener('change', (event) => {
  state.itemType = event.target.value
  state.previewRotation = 0
  if (state.placeMode) {
    rebuildPlacementPreview()
    updatePlacementPreview()
  }
  updateUi()
})
el('place-button').addEventListener('click', () => setPlaceMode(!state.placeMode))
el('walk-button').addEventListener('click', toggleWalkMode)
el('home-button').addEventListener('click', goHome)
el('render-button').addEventListener('click', () => {
  state.renderMode = !state.renderMode
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, state.renderMode ? 1.5 : 2))
  updateRenderEnvironment()
  resize()
  updateUi()
})
el('rotate-left').addEventListener('click', () => rotateSelected(-Math.PI / 12))
el('rotate-right').addEventListener('click', () => rotateSelected(Math.PI / 12))
el('delete-button').addEventListener('click', () => {
  deletePlacedObject()
})
el('download-button').addEventListener('click', () => {
  if (!state.data) return
  const placed_furniture = state.placed.map((item) => ({ id: item.id, type: item.type, floor_id: item.floorId, x: item.position[0], y: item.position[1], z: item.position[2], angle: item.rotation }))
  const blob = new Blob([JSON.stringify({ ...state.data, placed_furniture }, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'building-layout.json'
  link.click()
  URL.revokeObjectURL(link.href)
})

function rotateSelected(delta) {
  rotatePlacedObject(state.selected, delta)
}

function rotatePlacedObject(object, delta = Math.PI / 12) {
  if (!object?.userData.item) return false
  object.rotation.z += delta
  object.userData.item.rotation = object.rotation.z
  return true
}

function toggleWalkMode() {
  if (!state.data) {
    el('status').textContent = 'Hãy chọn file JSON trước khi bật chế độ di chuyển'
    return false
  }
  state.walkMode = !state.walkMode
  controls.enabled = !state.walkMode
  heldKeys.clear()
  if (state.walkMode) {
    const floor = activeFloor()
    const visibleTarget = state.viewMode === 'all' ? modelGroup : modelGroup.children.find((group) => group.userData.floorId === state.activeFloor)
    const box = new THREE.Box3().setFromObject(visibleTarget ?? modelGroup)
    const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3())
    camera.position.set(center.x, center.y, elevationOf(floor) + 1.65)
    walkYaw = 0
    walkPitch = 0
    updateWalkCamera()
    walkStartPosition.copy(camera.position)
    walkStartYaw = walkYaw
    walkStartPitch = walkPitch
    renderer.domElement.requestPointerLock?.()
  } else if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.()
  }
  updateUi()
  return true
}

function updateWalkCamera() {
  const cosPitch = Math.cos(walkPitch)
  const direction = new THREE.Vector3(Math.sin(walkYaw) * cosPitch, Math.cos(walkYaw) * cosPitch, Math.sin(walkPitch))
  camera.lookAt(camera.position.clone().add(direction))
}

function updateWalkMovement(delta) {
  if (!state.walkMode) return
  const speed = heldKeys.has('ShiftLeft') || heldKeys.has('ShiftRight') ? 6 : 3
  const forward = new THREE.Vector3(Math.sin(walkYaw), Math.cos(walkYaw), 0)
  const right = new THREE.Vector3(forward.y, -forward.x, 0)
  const movement = new THREE.Vector3()
  if (heldKeys.has('KeyW')) movement.add(forward)
  if (heldKeys.has('KeyS')) movement.sub(forward)
  if (heldKeys.has('KeyD')) movement.add(right)
  if (heldKeys.has('KeyA')) movement.sub(right)
  if (heldKeys.has('Space')) movement.z += 1
  if (heldKeys.has('KeyC')) movement.z -= 1
  if (movement.lengthSq()) camera.position.addScaledVector(movement.normalize(), speed * delta)
  updateWalkCamera()
}

window.addEventListener('keydown', (event) => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) return
  if (event.code === 'KeyM' && !event.repeat) {
    event.preventDefault()
    toggleWalkMode()
    return
  }
  if (event.code === 'KeyF' && !event.repeat) {
    event.preventDefault()
    setPlaceMode(!state.placeMode)
    if (!state.data) el('status').textContent = 'Hãy chọn file JSON trước khi bật chế độ xây'
    return
  }
  if (event.code === 'KeyR' && !event.repeat) {
    event.preventDefault()
    if (state.placeMode) {
      rotatePlacementPreview()
    } else {
      const target = state.walkMode ? objectAtCrosshair() : state.selected
      if (!rotatePlacedObject(target)) el('status').textContent = 'Hãy chọn hoặc ngắm vào món đồ rồi nhấn R'
    }
    return
  }
  if (event.code === 'KeyB' && !event.repeat) {
    event.preventDefault()
    goHome()
    return
  }
  if (state.walkMode && ['Delete', 'KeyX'].includes(event.code) && !event.repeat) {
    event.preventDefault()
    const target = objectAtCrosshair()
    if (!deletePlacedObject(target)) el('status').textContent = 'Hãy ngắm dấu + vào món đồ cần xóa'
    return
  }
  if (state.placeMode && event.code === 'KeyE' && !event.repeat) {
    event.preventDefault()
    placeFromWalkView()
    return
  }
  heldKeys.add(event.code)
  if (state.walkMode && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'Space', 'ShiftLeft', 'ShiftRight'].includes(event.code)) event.preventDefault()
})
window.addEventListener('keyup', (event) => heldKeys.delete(event.code))
document.addEventListener('mousemove', (event) => {
  if (!state.walkMode || document.pointerLockElement !== renderer.domElement) return
  // Positive yaw turns toward the camera's right in our Z-up coordinate system.
  walkYaw += event.movementX * .0022
  walkPitch = THREE.MathUtils.clamp(walkPitch - event.movementY * .0022, -Math.PI * .48, Math.PI * .48)
  updateWalkCamera()
})

function resize() {
  const width = viewport.clientWidth
  const height = viewport.clientHeight
  renderer.setSize(width, height, false)
  composer.setSize(width, height)
  camera.aspect = width / Math.max(height, 1)
  camera.updateProjectionMatrix()
}
new ResizeObserver(resize).observe(viewport)
resize()
updateUi()

renderer.setAnimationLoop(() => {
  const delta = Math.min(clock.getDelta(), .05)
  if (state.walkMode) updateWalkMovement(delta)
  else controls.update()
  if (state.placeMode) updatePlacementPreview()
  updateAimedObject()
  if (state.renderMode) composer.render()
  else renderer.render(scene, camera)
})
