import * as THREE from 'three'

/** Shared hardware materials of the musicians' instruments (look colours: `materialCache`). */
export const shoes = new THREE.MeshStandardMaterial({ color: '#0e0e10', roughness: 0.6 })
export const chrome = new THREE.MeshStandardMaterial({
  color: '#c9ccd2',
  metalness: 0.9,
  roughness: 0.25
})
export const blackPlastic = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.5 })
export const grille = new THREE.MeshStandardMaterial({
  color: '#4a4c52',
  metalness: 0.6,
  roughness: 0.5
})
export const cymbal = new THREE.MeshStandardMaterial({
  color: '#c9a227',
  metalness: 0.9,
  roughness: 0.3
})
export const drumShell = new THREE.MeshStandardMaterial({
  color: '#7a1020',
  metalness: 0.3,
  roughness: 0.3
})
export const drumHead = new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.6 })
export const keysWhite = new THREE.MeshStandardMaterial({ color: '#efefea', roughness: 0.4 })
export const stickWood = new THREE.MeshStandardMaterial({ color: '#d8b98a', roughness: 0.55 })
