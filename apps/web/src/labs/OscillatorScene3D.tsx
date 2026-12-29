import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Scene3D } from '@engilab/simulation-3d'
import type { OscillatorResult } from '@engilab/shared'

const WALL_X = -3.1
const BASE_X = 0.6
const MASS_HALF = 0.5
const LEVEL_Y = 0.35

const REGIME_COLOR: Record<OscillatorResult['regime'], string> = {
  Subamortecido: '#34d399',
  'Criticamente amortecido': '#fbbf24',
  Sobreamortecido: '#60a5fa',
}

function useSpringCurve() {
  return useMemo(() => {
    const coils = 15
    const points: THREE.Vector3[] = []
    const samples = 260
    for (let index = 0; index <= samples; index += 1) {
      const u = index / samples
      const envelope = Math.min(1, u * 14, (1 - u) * 14)
      const angle = u * coils * Math.PI * 2
      points.push(new THREE.Vector3(u, Math.sin(angle) * 0.16 * envelope, Math.cos(angle) * 0.16 * envelope))
    }
    return new THREE.CatmullRomCurve3(points)
  }, [])
}

function OscillatorModel({ result }: { result: OscillatorResult }) {
  const springCurve = useSpringCurve()
  const springRef = useRef<THREE.Mesh>(null)
  const massRef = useRef<THREE.Mesh>(null)
  const elapsed = useRef(0)

  const dataRef = useRef({
    series: result.series,
    duration: result.duration,
    maxDisplacement: result.maxDisplacement,
    x0: result.x0,
  })

  useEffect(() => {
    dataRef.current = {
      series: result.series,
      duration: result.duration,
      maxDisplacement: result.maxDisplacement,
      x0: result.x0,
    }
  }, [result.series, result.duration, result.maxDisplacement, result.x0])

  const color = REGIME_COLOR[result.regime]

  useFrame((_, delta) => {
    const { series, duration, maxDisplacement, x0 } = dataRef.current
    if (series.length < 2 || duration <= 0) return

    const speed = Math.max(1, duration / 10)
    elapsed.current = (elapsed.current + Math.min(delta, 0.1) * speed) % duration
    const progress = Math.min(1, Math.max(0, elapsed.current / duration))
    const index = Math.min(series.length - 1, Math.round(progress * (series.length - 1)))
    const point = series[index]
    if (!point) return

    const reference = Math.max(maxDisplacement, Math.abs(x0), 0.05)
    const visualScale = Math.min(5, 1.25 / reference)
    const displacement = Math.max(-1.25, Math.min(1.25, point.x * visualScale))
    const massX = BASE_X + displacement

    if (massRef.current) massRef.current.position.x = massX
    if (springRef.current) {
      const length = Math.max(0.25, massX - MASS_HALF - WALL_X)
      springRef.current.scale.x = length
    }
  })

  return (
    <>
      {/* Parede fixa */}
      <mesh position={[WALL_X - 0.18, 0.1, 0]}>
        <boxGeometry args={[0.36, 2.9, 1.5]} />
        <meshStandardMaterial color="#334155" roughness={0.8} metalness={0.1} />
      </mesh>

      {/* Mola helicoidal */}
      <mesh ref={springRef} position={[WALL_X, LEVEL_Y, 0]} scale={[2.6, 1, 1]}>
        <tubeGeometry args={[springCurve, 220, 0.032, 6, false]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.85} />
      </mesh>

      {/* Massa oscilante */}
      <mesh ref={massRef} position={[BASE_X, LEVEL_Y, 0]}>
        <boxGeometry args={[MASS_HALF * 2, MASS_HALF * 2, MASS_HALF * 2]} />
        <meshStandardMaterial color={color} roughness={0.3} metalness={0.25} emissive={color} emissiveIntensity={0.08} />
      </mesh>

      {/* Guia horizontal */}
      <mesh position={[-0.9, LEVEL_Y - 0.62, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.035, 0.035, 4.2, 12]} />
        <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.7} />
      </mesh>
    </>
  )
}

export default function OscillatorScene3D({ result }: { result: OscillatorResult }) {
  return (
    <Scene3D
      height={360}
      cameraPosition={[1.2, 2.4, 8.6]}
      background="#0f172a"
      ariaLabel="Simulação tridimensional do sistema massa-mola amortecido"
    >
      <OscillatorModel result={result} />
    </Scene3D>
  )
}
