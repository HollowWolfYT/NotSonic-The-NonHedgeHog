import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * SONIC 2.5D ENGINE - VERSION 2.0 (REFACTORED)
 * Fixes: Continuous Terrain (No Gaps), Water Physics, Particle Systems, Advanced AI.
 */

const SONIC_URL = "/assets/sonic_forces_sonic_rig.glb";
const ANIM = {
	idle: "sonic_mouthl_skeleton|idle",
	run: "sonic_mouthl_skeleton|run",
	walk: "sonic_mouthl_skeleton|walk",
	fall: "sonic_mouthl_skeleton|fall",
	land: "sonic_mouthl_skeleton|stompland",
	ball: "sonic_mouthl_skeleton|ball",
	squat: "sonic_mouthl_skeleton|squat",
	boost: "sonic_mouthl_skeleton|boost",
	dash: "sonic_mouthl_skeleton|dash",
};

const PHYS = {
	gravity: -65,      // Snappy gravity
	waterGravity: -20, // Buoyancy
	accel: 80,        // Fast acceleration
	friction: 0.97,    // Ground friction (slightly less so you keep speed)
	waterFriction: 0.92,
	airDrag: 0.995,    // Less air resistance
	maxSpeed: 50,      // Higher top speed
	boostSpeed: 70,    // Super speed
	jumpVel: 42,       // High jump for fun platforming
	loopMinSpeed: 12,  // Speed required to enter loop
	loopRadius: 18,    // Larger loop for better visibility
	springYellow: 50,  // Medium launch
	springRed: 100,    // High launch - strong enough to clear obstacles
	groundSnap: 3.0,   // More forgiving snap to catch the ground (increased)
	groundProbe: 20.0, // Deep probe to ensure we find the floor even when falling fast (increased)
	rollFriction: 1.0, // NO friction loss when rolling - maintain speed
	rollAccel: 15,     // Rolling gradually speeds up on flat ground
	rollMinSpeed: 3,   // Minimum speed before auto-stopping roll
	lockZ: 0,
	waterLevel: -15,
	wallPushback: 0.3, // Gentler wall pushback for sliding
	slopeThreshold: 0.7, // Maximum slope angle before considered a wall
};

const parallaxLayers = [];
const entities = [];
const particles = [];

// ---- Renderer Setup ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.style.margin = "0";
document.body.style.overflow = "hidden";
document.body.appendChild(renderer.domElement);

// ---- Scene Setup ----
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x00CCFF);  // Classic GHZ bright cyan sky
scene.fog = new THREE.Fog(0x00CCFF, 150, 600);

// ---- Lighting ----
scene.add(new THREE.HemisphereLight(0xffffff, 0x395a86, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(50, 100, 50);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 500;
sun.shadow.camera.left = -200;
sun.shadow.camera.right = 1000;
sun.shadow.camera.top = 200;
sun.shadow.camera.bottom = -200;
scene.add(sun);

// ---- Camera ----
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.position.set(0, 10, 35);

// ---- HUD (Classic Sonic Style) ----
const hud = document.createElement("div");
hud.style.position = "fixed";
hud.style.left = "20px";
hud.style.top = "20px";
hud.style.padding = "10px 15px";
hud.style.background = "transparent";
hud.style.color = "#fff";
hud.style.fontFamily = "'Arial Black', 'Helvetica', sans-serif";
hud.style.fontSize = "20px";
hud.style.lineHeight = "1.6";
hud.style.textShadow = "2px 2px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000";
hud.style.zIndex = "100";
hud.style.userSelect = "none";
hud.innerHTML = `
  <div><span style="color:#FFDD00">SCORE</span> <span id="score" style="color:#FFF">000000</span></div>
  <div><span style="color:#FFDD00">TIME</span> <span id="time" style="color:#FFF">0:00</span></div>
  <div><span style="color:#FFDD00">RINGS</span> <span id="rings" style="color:#FFF">0</span></div>
  <div id="msg" style="margin-top:10px;font-size:24px;"></div>
`;
document.body.appendChild(hud);
const scoreEl = document.getElementById("score");
const timeEl = document.getElementById("time");
const ringsEl = document.getElementById("rings");

// Power-up notification overlay
const powerupNotify = document.createElement("div");
powerupNotify.style.cssText = `
	position: fixed;
	top: 50%;
	left: 50%;
	transform: translate(-50%, -50%);
	font-family: 'Arial Black', sans-serif;
	font-size: 36px;
	color: #FFD700;
	text-shadow: 3px 3px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000;
	z-index: 200;
	pointer-events: none;
	opacity: 0;
	transition: opacity 0.3s;
`;
document.body.appendChild(powerupNotify);

// Show power-up notification
function showPowerupText(text, color = '#FFD700') {
	powerupNotify.textContent = text;
	powerupNotify.style.color = color;
	powerupNotify.style.opacity = '1';
	setTimeout(() => {
		powerupNotify.style.opacity = '0';
	}, 1500);
}

// Level/Act system
let currentAct = 1;
let score = 0;
let startTime = Date.now();
let bossActive = false;
let boss = null;

// ---- Player State ----
const player = {
	root: new THREE.Group(),
	xVel: 0,
	yVel: 0,
	state: "AIR", // GROUND, AIR, LOOP
	loopAngle: 0,
	loopCenter: new THREE.Vector2(0, 0),
	currentLoopRadius: PHYS.loopRadius,
	currentLoop: null, // Reference to current loop for depth layering
	onGround: false,
	groundNormal: new THREE.Vector3(0, 1, 0),
	rolling: false,
	spindashCharge: 0,
	rings: 0,
	invulnFrames: 0,
	isUnderwater: false,
	hasShield: false, // Blue shield power-up
	model: null,
	mixer: null,
	actions: {},
	active: null,
	// Layer system for depth collision
	currentLayer: 0, // 0 = foreground, 1 = background
	targetZ: 0, // For smooth Z transitions
	currentTube: null, // Reference to current transport tube
};
scene.add(player.root);
player.root.position.set(0, 5, PHYS.lockZ);
player.targetZ = PHYS.lockZ; // Initialize targetZ

// ---- Procedural Textures ----
const Textures = {
	checkered: null,
	striped: null,
	grass: null,
	mountains: null,
	clouds: null,
	water: null,
};

function generateTextures() {
	// Classic GHZ Checkered Ground - LARGE visible checkers like the original
	const canvas = document.createElement("canvas");
	canvas.width = 128;
	canvas.height = 128;
	const ctx = canvas.getContext("2d");

	// GHZ uses warm orange-brown tones - more saturated
	const lightBrown = "#E8A040";  // Bright orange-brown
	const darkBrown = "#B06020";   // Dark orange-brown
	const checkerSize = 64;  // Large checkers - only 2x2 per tile

	for (let y = 0; y < 2; y++) {
		for (let x = 0; x < 2; x++) {
			ctx.fillStyle = (x + y) % 2 === 0 ? lightBrown : darkBrown;
			ctx.fillRect(x * checkerSize, y * checkerSize, checkerSize, checkerSize);
		}
	}
	Textures.checkered = new THREE.CanvasTexture(canvas);
	Textures.checkered.wrapS = Textures.checkered.wrapT = THREE.RepeatWrapping;
	Textures.checkered.repeat.set(0.1, 0.1);  // Scale up the pattern
	Textures.checkered.magFilter = THREE.NearestFilter;  // Pixelated look

	// Loop Texture - Large checkered pattern
	const canvas2 = document.createElement("canvas");
	canvas2.width = 64;
	canvas2.height = 64;
	const ctx2 = canvas2.getContext("2d");
	const loopCheckerSize = 32;
	for (let y = 0; y < 2; y++) {
		for (let x = 0; x < 2; x++) {
			ctx2.fillStyle = (x + y) % 2 === 0 ? lightBrown : darkBrown;
			ctx2.fillRect(x * loopCheckerSize, y * loopCheckerSize, loopCheckerSize, loopCheckerSize);
		}
	}
	Textures.striped = new THREE.CanvasTexture(canvas2);
	Textures.striped.wrapS = Textures.striped.wrapT = THREE.RepeatWrapping;
	Textures.striped.repeat.set(8, 8);
	Textures.striped.magFilter = THREE.NearestFilter;

	// Classic GHZ Grass - Bright vibrant green with checkered pattern
	const canvas3 = document.createElement("canvas");
	canvas3.width = 64;
	canvas3.height = 64;
	const ctx3 = canvas3.getContext("2d");

	// GHZ uses bright lime green - more saturated
	const lightGreen = "#00FF00";
	const darkGreen = "#00BB00";

	// Checkered grass pattern - larger squares
	for (let y = 0; y < 2; y++) {
		for (let x = 0; x < 2; x++) {
			ctx3.fillStyle = (x + y) % 2 === 0 ? lightGreen : darkGreen;
			ctx3.fillRect(x * 32, y * 32, 32, 32);
		}
	}
	Textures.grass = new THREE.CanvasTexture(canvas3);
	Textures.grass.wrapS = Textures.grass.wrapT = THREE.RepeatWrapping;
	Textures.grass.magFilter = THREE.NearestFilter;

	// Water - Classic GHZ blue water with waves
	const canvasW = document.createElement("canvas");
	canvasW.width = 128; canvasW.height = 64;
	const ctxW = canvasW.getContext("2d");
	// Deep blue water
	ctxW.fillStyle = "#0066CC";
	ctxW.fillRect(0, 0, 128, 64);
	// Lighter wave highlights
	ctxW.fillStyle = "#0088FF";
	for (let i = 0; i < 8; i++) {
		ctxW.fillRect(i * 16, 0, 8, 4);
		ctxW.fillRect(i * 16 + 8, 16, 8, 4);
		ctxW.fillRect(i * 16, 32, 8, 4);
		ctxW.fillRect(i * 16 + 8, 48, 8, 4);
	}
	Textures.water = new THREE.CanvasTexture(canvasW);
	Textures.water.wrapS = Textures.water.wrapT = THREE.RepeatWrapping;

	// =========================================================================
	// BEAUTIFUL SKY GRADIENT TEXTURE
	// =========================================================================
	const canvas4 = document.createElement("canvas");
	canvas4.width = 512; canvas4.height = 512;
	const ctx4 = canvas4.getContext("2d");

	// Classic bright blue sky - Green Hill Zone style
	const skyGrad = ctx4.createLinearGradient(0, 0, 0, 512);
	skyGrad.addColorStop(0, "#0088FF");    // Bright blue at top
	skyGrad.addColorStop(0.4, "#00AAFF");  // Sky blue
	skyGrad.addColorStop(0.7, "#44CCFF");  // Light cyan
	skyGrad.addColorStop(1, "#88DDFF");    // Pale blue at horizon
	ctx4.fillStyle = skyGrad;
	ctx4.fillRect(0, 0, 512, 512);

	Textures.sky = new THREE.CanvasTexture(canvas4);
}

// 3D Cloud mesh array for realistic clouds
const clouds3D = [];
generateTextures();

function createParallax() {
	// =========================================================================
	// REALISTIC 3D BACKGROUND WITH VOLUMETRIC CLOUDS
	// =========================================================================

	// Create beautiful gradient sky backdrop
	const skyGeo = new THREE.PlaneGeometry(15000, 800);
	const skyMat = new THREE.ShaderMaterial({
		uniforms: {
			topColor: { value: new THREE.Color(0x0066cc) },
			bottomColor: { value: new THREE.Color(0x87ceeb) },
			offset: { value: 400 },
			exponent: { value: 0.6 }
		},
		vertexShader: `
			varying vec2 vUV;
			void main() {
				vUV = uv;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
			}
		`,
		fragmentShader: `
			uniform vec3 topColor;
			uniform vec3 bottomColor;
			varying vec2 vUV;
			void main() {
				float h = vUV.y;
				gl_FragColor = vec4(mix(bottomColor, topColor, h), 1.0);
			}
		`,
		side: THREE.DoubleSide,
		depthWrite: false
	});
	const skyPlane = new THREE.Mesh(skyGeo, skyMat);
	skyPlane.position.set(0, 150, -300);
	skyPlane.renderOrder = -100;
	scene.add(skyPlane);
	parallaxLayers.push({ mesh: skyPlane, factor: 0.1 });

	// =========================================================================
	// 3D VOLUMETRIC CLOUDS - Multiple puffy cloud meshes
	// =========================================================================
	function create3DCloud(x, y, z, scale) {
		const cloudGroup = new THREE.Group();

		// Create multiple spheres to form a puffy cloud
		const cloudMat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 0.95
		});

		// Main cloud puffs - arranged to look like a cumulus cloud
		const puffs = [
			{ x: 0, y: 0, z: 0, r: 8 },
			{ x: 6, y: 1, z: 0, r: 7 },
			{ x: -5, y: 0.5, z: 0, r: 6 },
			{ x: 10, y: -1, z: 0, r: 5 },
			{ x: -9, y: -0.5, z: 0, r: 5 },
			{ x: 3, y: 3, z: 0, r: 5 },
			{ x: -3, y: 2, z: 0, r: 4 },
			{ x: 7, y: 2.5, z: 0, r: 4 },
			{ x: 12, y: 0, z: 0, r: 4 },
			{ x: -7, y: 2, z: 0, r: 3.5 },
			// Add depth with z-offset puffs
			{ x: 2, y: 1, z: 3, r: 5 },
			{ x: -2, y: 0, z: -3, r: 4 },
			{ x: 5, y: 0.5, z: 2, r: 4 },
		];

		puffs.forEach(puff => {
			const geo = new THREE.SphereGeometry(puff.r * scale, 12, 8);
			const mesh = new THREE.Mesh(geo, cloudMat);
			mesh.position.set(puff.x * scale, puff.y * scale, puff.z * scale);
			cloudGroup.add(mesh);
		});

		// Add shading - darker bottom
		const shadowMat = new THREE.MeshBasicMaterial({
			color: 0xaabbcc,
			transparent: true,
			opacity: 0.6
		});
		const shadowPuffs = [
			{ x: 0, y: -2, z: 0, r: 7 },
			{ x: 5, y: -2.5, z: 0, r: 5 },
			{ x: -4, y: -2, z: 0, r: 5 },
		];
		shadowPuffs.forEach(puff => {
			const geo = new THREE.SphereGeometry(puff.r * scale, 10, 6);
			const mesh = new THREE.Mesh(geo, shadowMat);
			mesh.position.set(puff.x * scale, puff.y * scale, puff.z * scale);
			cloudGroup.add(mesh);
		});

		cloudGroup.position.set(x, y, z);
		return cloudGroup;
	}

	// Create multiple 3D clouds at different positions and depths - LOWERED for visibility
	const cloudPositions = [
		{ x: -200, y: 50, z: -180, scale: 1.5 },
		{ x: 150, y: 65, z: -200, scale: 2.0 },
		{ x: 400, y: 40, z: -160, scale: 1.2 },
		{ x: 700, y: 55, z: -190, scale: 1.8 },
		{ x: 1000, y: 45, z: -170, scale: 1.4 },
		{ x: 1350, y: 70, z: -210, scale: 2.2 },
		{ x: 1700, y: 42, z: -155, scale: 1.3 },
		{ x: 2100, y: 60, z: -185, scale: 1.9 },
		{ x: 2500, y: 48, z: -175, scale: 1.5 },
		{ x: 2900, y: 62, z: -195, scale: 1.7 },
		{ x: 3300, y: 52, z: -165, scale: 1.4 },
		{ x: 3700, y: 72, z: -205, scale: 2.0 },
		// Higher distant small clouds
		{ x: 50, y: 85, z: -250, scale: 0.8 },
		{ x: 550, y: 90, z: -260, scale: 0.9 },
		{ x: 1150, y: 88, z: -240, scale: 0.7 },
		{ x: 1850, y: 95, z: -255, scale: 0.85 },
		{ x: 2650, y: 92, z: -245, scale: 0.75 },
	];

	cloudPositions.forEach(pos => {
		const cloud = create3DCloud(pos.x, pos.y, pos.z, pos.scale);
		scene.add(cloud);
		clouds3D.push({ mesh: cloud, baseX: pos.x, baseY: pos.y, z: pos.z, scale: pos.scale });
		parallaxLayers.push({ mesh: cloud, factor: 0.3 + (Math.abs(pos.z) / 1000) });
	});

	// =========================================================================
	// DISTANT MOUNTAINS/HILLS - Blue silhouettes with depth
	// =========================================================================

	// Far mountains - misty blue
	const farMountainShape = new THREE.Shape();
	farMountainShape.moveTo(-5000, 0);
	for (let x = -5000; x <= 5000; x += 200) {
		const height = 80 + Math.sin(x * 0.003) * 40 + Math.sin(x * 0.007) * 25 + Math.random() * 20;
		farMountainShape.lineTo(x, height);
	}
	farMountainShape.lineTo(5000, 0);
	farMountainShape.lineTo(-5000, 0);

	const farMountainGeo = new THREE.ShapeGeometry(farMountainShape);
	const farMountainMat = new THREE.MeshBasicMaterial({
		color: 0x4a7090,
		transparent: true,
		opacity: 0.7,
		depthWrite: false
	});
	const farMountains = new THREE.Mesh(farMountainGeo, farMountainMat);
	farMountains.position.set(0, -20, -250);
	farMountains.renderOrder = -50;
	scene.add(farMountains);
	parallaxLayers.push({ mesh: farMountains, factor: 0.25 });

	// Mid mountains - slightly darker
	const midMountainShape = new THREE.Shape();
	midMountainShape.moveTo(-5000, 0);
	for (let x = -5000; x <= 5000; x += 150) {
		const height = 60 + Math.sin(x * 0.004 + 1) * 35 + Math.sin(x * 0.009) * 20 + Math.random() * 15;
		midMountainShape.lineTo(x, height);
	}
	midMountainShape.lineTo(5000, 0);
	midMountainShape.lineTo(-5000, 0);

	const midMountainGeo = new THREE.ShapeGeometry(midMountainShape);
	const midMountainMat = new THREE.MeshBasicMaterial({
		color: 0x2d5a4a,
		transparent: true,
		opacity: 0.8,
		depthWrite: false
	});
	const midMountains = new THREE.Mesh(midMountainGeo, midMountainMat);
	midMountains.position.set(0, -30, -180);
	midMountains.renderOrder = -40;
	scene.add(midMountains);
	parallaxLayers.push({ mesh: midMountains, factor: 0.4 });

	// Near hills - green
	const nearHillShape = new THREE.Shape();
	nearHillShape.moveTo(-5000, 0);
	for (let x = -5000; x <= 5000; x += 100) {
		const height = 40 + Math.sin(x * 0.005 + 2) * 25 + Math.sin(x * 0.012) * 15 + Math.random() * 10;
		nearHillShape.lineTo(x, height);
	}
	nearHillShape.lineTo(5000, 0);
	nearHillShape.lineTo(-5000, 0);

	const nearHillGeo = new THREE.ShapeGeometry(nearHillShape);
	const nearHillMat = new THREE.MeshBasicMaterial({
		color: 0x1a4030,
		depthWrite: false
	});
	const nearHills = new THREE.Mesh(nearHillGeo, nearHillMat);
	nearHills.position.set(0, -40, -100);
	nearHills.renderOrder = -30;
	scene.add(nearHills);
	parallaxLayers.push({ mesh: nearHills, factor: 0.6 });

	// =========================================================================
	// OCEAN/WATER at the bottom
	// =========================================================================
	const oceanGeo = new THREE.PlaneGeometry(15000, 300);
	const oceanMat = new THREE.MeshBasicMaterial({
		color: 0x0066aa,
		transparent: true,
		opacity: 0.9,
		depthWrite: false
	});
	const ocean = new THREE.Mesh(oceanGeo, oceanMat);
	ocean.position.set(0, -120, -150);
	ocean.renderOrder = -45;
	scene.add(ocean);
	parallaxLayers.push({ mesh: ocean, factor: 0.35 });
}
createParallax();

// ---- Level Entities ----
// Layer-based collision system
const collisionLayers = {
	foreground: [], // Layer 0 - main gameplay layer
	background: []  // Layer 1 - behind scenery layer
};
// Keep levelMeshes as alias to foreground for backwards compatibility
const levelMeshes = collisionLayers.foreground;
const loopMeshes = [];
const loopObjects = []; // Store full loop data for depth rendering
const layerSwitchTriggers = []; // Triggers that change player's layer
const scatteredRings = [];
const finishX = 2600; // GHZ Act 1 finish line

// Helper to get active collision meshes based on player's current layer
function getActiveCollisionMeshes() {
	return player.currentLayer === 0 ? collisionLayers.foreground : collisionLayers.background;
}

const ringGroup = new THREE.Group();
scene.add(ringGroup);

function makeRing() {
	const m = new THREE.Mesh(
		new THREE.TorusGeometry(0.5, 0.15, 12, 24),
		new THREE.MeshStandardMaterial({
			color: 0xffd84a,
			metalness: 0.8,
			roughness: 0.2,
			emissive: 0x664400,
		})
	);
	m.castShadow = true;
	return m;
}

/**
 * Particle System
 */
class Particle {
	constructor(pos, vel, color, size = 0.5) {
		const geom = new THREE.BoxGeometry(size, size, size);
		const mat = new THREE.MeshBasicMaterial({ color });
		this.mesh = new THREE.Mesh(geom, mat);
		this.mesh.position.copy(pos);
		this.vel = vel;
		this.life = 1.0;
		scene.add(this.mesh);
	}
	update(dt) {
		this.life -= dt * 2.0;
		this.vel.y += PHYS.gravity * 0.5 * dt;
		this.mesh.position.add(this.vel.clone().multiplyScalar(dt));
		this.mesh.scale.setScalar(this.life);
		if (this.life <= 0) {
			scene.remove(this.mesh);
			return false;
		}
		return true;
	}
}

function spawnExplosion(pos, color = 0xffffff) {
	for (let i = 0; i < 8; i++) {
		const vel = new THREE.Vector3((Math.random() - 0.5) * 20, Math.random() * 20, (Math.random() - 0.5) * 5);
		particles.push(new Particle(pos, vel, color));
	}
}

/**
 * Continuous Terrain Generator
 * Creates terrain with checkered brown sides and bright green grass top.
 */
function createTerrainMesh(points, width = 20, depth = 15) {
	const shape = new THREE.Shape();
	shape.moveTo(points[0].x, -50); // Bottom floor
	for (const p of points) shape.lineTo(p.x, p.y);
	shape.lineTo(points[points.length - 1].x, -50);
	shape.closePath();

	const extrudeSettings = { depth: width, bevelEnabled: false };
	const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
	geometry.translate(0, 0, -width / 2);

	// Brown checkered terrain body
	const material = new THREE.MeshStandardMaterial({
		map: Textures.checkered,
		roughness: 0.8
	});
	const mesh = new THREE.Mesh(geometry, material);
	mesh.receiveShadow = true;
	mesh.castShadow = true;
	scene.add(mesh);
	levelMeshes.push(mesh);

	// Add THICK Grass Top Layer - like classic GHZ
	const grassHeight = 3;  // Thick visible grass layer
	for (let i = 0; i < points.length - 1; i++) {
		const p1 = points[i];
		const p2 = points[i + 1];
		const segLength = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));

		// Create a box for each segment of grass
		const grassGeom = new THREE.BoxGeometry(segLength + 0.5, grassHeight, width + 2);
		const grassMat = new THREE.MeshStandardMaterial({
			map: Textures.grass,
			roughness: 0.9
		});
		const grassMesh = new THREE.Mesh(grassGeom, grassMat);

		// Position at midpoint of segment
		const midX = (p1.x + p2.x) / 2;
		const midY = (p1.y + p2.y) / 2 + grassHeight / 2;
		grassMesh.position.set(midX, midY, 0);

		// Rotate to match slope
		const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
		grassMesh.rotation.z = angle;

		grassMesh.receiveShadow = true;
		scene.add(grassMesh);
		levelMeshes.push(grassMesh);
	}
}

function createPalmTree(x, y) {
	const group = new THREE.Group();

	// GHZ-style checkered trunk
	const trunkHeight = 10 + Math.random() * 5;
	const trunk = new THREE.Mesh(
		new THREE.CylinderGeometry(0.6, 1.0, trunkHeight, 8),
		new THREE.MeshStandardMaterial({ map: Textures.checkered })
	);
	trunk.position.y = trunkHeight / 2;
	trunk.castShadow = true;
	group.add(trunk);

	// GHZ-style palm fronds - bright green, spread out
	const leafMat = new THREE.MeshStandardMaterial({
		color: 0x00DD00,
		side: THREE.DoubleSide,
		roughness: 0.8
	});

	// Create 6-8 drooping fronds
	const frondCount = 6 + Math.floor(Math.random() * 3);
	for (let i = 0; i < frondCount; i++) {
		const angle = (Math.PI * 2 * i) / frondCount;
		const frondLength = 5 + Math.random() * 2;

		// Each frond is a stretched cone shape
		const frond = new THREE.Mesh(
			new THREE.ConeGeometry(frondLength, 1, 4),
			leafMat
		);
		frond.position.y = trunkHeight;
		frond.position.x = Math.cos(angle) * 1.5;
		frond.position.z = Math.sin(angle) * 1.5;

		// Tilt outward and droop
		frond.rotation.z = Math.PI / 2 + 0.3;
		frond.rotation.y = angle;
		frond.scale.set(0.3, 1, 1);
		frond.castShadow = true;

		group.add(frond);
	}

	// Add a coconut cluster at the top
	const coconutMat = new THREE.MeshStandardMaterial({ color: 0x8B4513 });
	for (let i = 0; i < 3; i++) {
		const coconut = new THREE.Mesh(
			new THREE.SphereGeometry(0.4, 8, 8),
			coconutMat
		);
		coconut.position.y = trunkHeight - 0.5;
		coconut.position.x = Math.cos(i * 2) * 0.5;
		coconut.position.z = Math.sin(i * 2) * 0.5;
		group.add(coconut);
	}

	group.position.set(x, y, -8 + Math.random() * 4);
	scene.add(group);
}

// GHZ Sunflowers - iconic decoration
function createSunflower(x, y) {
	const group = new THREE.Group();

	// Stem
	const stem = new THREE.Mesh(
		new THREE.CylinderGeometry(0.1, 0.15, 3, 6),
		new THREE.MeshStandardMaterial({ color: 0x228B22 })
	);
	stem.position.y = 1.5;
	group.add(stem);

	// Flower head (yellow petals)
	const petalMat = new THREE.MeshStandardMaterial({ color: 0xFFDD00 });
	const petalCount = 10;
	for (let i = 0; i < petalCount; i++) {
		const angle = (Math.PI * 2 * i) / petalCount;
		const petal = new THREE.Mesh(
			new THREE.SphereGeometry(0.4, 6, 6),
			petalMat
		);
		petal.position.y = 3;
		petal.position.x = Math.cos(angle) * 0.6;
		petal.position.z = Math.sin(angle) * 0.3;
		petal.scale.set(1, 0.3, 0.5);
		group.add(petal);
	}

	// Brown center
	const center = new THREE.Mesh(
		new THREE.SphereGeometry(0.5, 8, 8),
		new THREE.MeshStandardMaterial({ color: 0x8B4513 })
	);
	center.position.y = 3;
	group.add(center);

	group.position.set(x, y, 2);
	scene.add(group);
}

function createSpring(x, y, type = 'yellow') {
	const power = type === 'red' ? PHYS.springRed : PHYS.springYellow;
	const mat = new THREE.MeshStandardMaterial({ color: type === 'red' ? 0xff0000 : 0xffff00, emissive: type === 'red' ? 0x440000 : 0x444400 });
	const base = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 4), new THREE.MeshStandardMaterial({ color: 0x888888 }));
	const top = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1, 3.5), mat);

	const group = new THREE.Group();
	base.position.y = 0.5;
	top.position.y = 1.3;
	base.castShadow = true;
	top.castShadow = true;
	group.add(base);
	group.add(top);
	// Position above grass layer (grass is ~3 units thick)
	group.position.set(x, y + 3.5, 0);

	scene.add(group);
	entities.push({ mesh: group, type: 'SPRING', power });
}

function createSpikes(x, y) {
	const group = new THREE.Group();
	// Bright silver spikes that are easy to see
	const mat = new THREE.MeshStandardMaterial({
		color: 0xDDDDDD,
		metalness: 0.95,
		roughness: 0.05,
		emissive: 0x222222 // Slight glow to make them visible
	});
	// Shorter spikes - can be jumped over easily
	const geom = new THREE.ConeGeometry(0.7, 2, 4);

	// Create 5 spikes in a row for visibility
	for (let i = -2; i <= 2; i++) {
		const spike = new THREE.Mesh(geom, mat);
		spike.position.set(i * 1.4, 1, 0);
		spike.castShadow = true;
		group.add(spike);
	}

	// Red warning base platform so players notice - thinner
	const base = new THREE.Mesh(
		new THREE.BoxGeometry(8, 0.5, 4),
		new THREE.MeshStandardMaterial({ color: 0xAA0000 })
	);
	base.position.y = 0;
	group.add(base);

	// Position sitting on top of grass layer (grass is ~3 units thick on terrain)
	group.position.set(x, y + 6, 0);
	scene.add(group);
	entities.push({ mesh: group, type: 'HAZARD', hazardType: 'SPIKES' });
}

function createMotobug(x, y) {
	const group = new THREE.Group();
	// Bigger, more visible motobug
	const body = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 16), new THREE.MeshStandardMaterial({ color: 0xff0000 }));
	const head = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 8), new THREE.MeshStandardMaterial({ color: 0x333333 }));
	head.position.set(1.5, 0.7, 0);
	// Add eyes
	const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
	const eye1 = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), eyeMat);
	const eye2 = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), eyeMat);
	eye1.position.set(1.8, 1.0, 0.4);
	eye2.position.set(1.8, 1.0, -0.4);
	group.add(body, head, eye1, eye2);

	body.castShadow = true;

	// Position well above grass layer (grass is ~3 units thick) - much higher to be visible
	group.position.set(x, y + 10, 0);
	scene.add(group);

	entities.push({
		type: 'ENEMY',
		enemyType: 'MOTOBUG',
		mesh: group,
		startX: x,
		baseY: y, // Store the terrain Y for reference
		range: 15,
		dir: 1,
		speed: 5,
		alive: true,
		needsGroundSnap: true // Flag to snap to ground
	});
}

function createBuzzBomber(x, y) {
	const group = new THREE.Group();
	// Bigger, more visible buzzer
	const body = new THREE.Mesh(new THREE.BoxGeometry(3, 1.5, 1.5), new THREE.MeshStandardMaterial({ color: 0x0044ff }));
	const wings = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 3), new THREE.MeshStandardMaterial({ color: 0xcccccc, transparent: true, opacity: 0.7 }));
	wings.position.y = 1.0;
	// Stinger
	const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.5, 8), new THREE.MeshStandardMaterial({ color: 0xffff00 }));
	stinger.rotation.x = Math.PI / 2;
	stinger.position.set(0, -0.5, 1.2);
	// Eyes
	const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 0.3 });
	const eye1 = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), eyeMat);
	const eye2 = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), eyeMat);
	eye1.position.set(-0.7, 0.3, 0.7);
	eye2.position.set(0.7, 0.3, 0.7);
	group.add(body, wings, stinger, eye1, eye2);

	body.castShadow = true;

	group.position.set(x, y, 0);
	scene.add(group);

	entities.push({
		type: 'ENEMY',
		enemyType: 'BUZZER',
		mesh: group,
		startX: x,
		startY: y,
		range: 20,
		dir: 1,
		speed: 8,
		alive: true
	});
}

// Chopper - Piranha-like robot that jumps from under bridges (GHZ exclusive)
function createChopper(x, y) {
	const group = new THREE.Group();

	// Body - piranha-shaped
	const body = new THREE.Mesh(
		new THREE.SphereGeometry(1.2, 12, 8),
		new THREE.MeshStandardMaterial({ color: 0xff4400, metalness: 0.4 })
	);
	body.scale.set(1, 0.8, 0.6);

	// Fins
	const finMat = new THREE.MeshStandardMaterial({ color: 0xff6600 });
	const topFin = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.5, 4), finMat);
	topFin.position.set(0, 1.0, 0);
	topFin.rotation.z = 0;

	const tailFin = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.2, 4), finMat);
	tailFin.position.set(-1.2, 0, 0);
	tailFin.rotation.z = Math.PI / 2;

	// Mouth with teeth
	const mouth = new THREE.Mesh(
		new THREE.BoxGeometry(0.8, 0.4, 0.5),
		new THREE.MeshStandardMaterial({ color: 0x333333 })
	);
	mouth.position.set(1.0, -0.2, 0);

	// Teeth
	const toothMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
	for (let i = 0; i < 4; i++) {
		const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 4), toothMat);
		tooth.position.set(1.0 + (i % 2) * 0.2, -0.1 + (i < 2 ? 0.2 : -0.2), (i % 2 - 0.5) * 0.3);
		tooth.rotation.x = i < 2 ? 0 : Math.PI;
		group.add(tooth);
	}

	// Eyes
	const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 0.5 });
	const eye1 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), eyeMat);
	const eye2 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), eyeMat);
	eye1.position.set(0.6, 0.4, 0.5);
	eye2.position.set(0.6, 0.4, -0.5);

	group.add(body, topFin, tailFin, mouth, eye1, eye2);
	body.castShadow = true;

	group.position.set(x, y - 10, 0); // Start below water/bridge level
	scene.add(group);

	entities.push({
		type: 'ENEMY',
		enemyType: 'CHOPPER',
		mesh: group,
		startX: x,
		startY: y,
		baseY: y - 10, // Starting position underwater
		jumpHeight: 25, // How high it jumps
		jumpTimer: Math.random() * 2, // Stagger jump timing
		jumpCooldown: 3.0, // Time between jumps
		alive: true
	});
}

// Newtron - Camouflaged enemy that appears when player approaches (GHZ exclusive)
function createNewtron(x, y, variant = 'blue') {
	const group = new THREE.Group();

	// Body - lizard/chameleon shaped
	const bodyColor = variant === 'blue' ? 0x0066cc : 0x00cc66;
	const body = new THREE.Mesh(
		new THREE.CapsuleGeometry(0.8, 2, 8, 12),
		new THREE.MeshStandardMaterial({ color: bodyColor, metalness: 0.3 })
	);
	body.rotation.z = Math.PI / 2;

	// Head
	const head = new THREE.Mesh(
		new THREE.SphereGeometry(0.6, 8, 8),
		new THREE.MeshStandardMaterial({ color: bodyColor })
	);
	head.position.set(1.5, 0, 0);
	head.scale.set(1.2, 1, 0.8);

	// Eyes
	const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 0.5 });
	const eye1 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), eyeMat);
	const eye2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), eyeMat);
	eye1.position.set(1.7, 0.3, 0.4);
	eye2.position.set(1.7, 0.3, -0.4);

	// Tail
	const tail = new THREE.Mesh(
		new THREE.ConeGeometry(0.4, 2, 6),
		new THREE.MeshStandardMaterial({ color: bodyColor })
	);
	tail.position.set(-1.8, 0, 0);
	tail.rotation.z = -Math.PI / 2;

	// Legs
	const legMat = new THREE.MeshStandardMaterial({ color: bodyColor });
	const legPositions = [[0.5, -0.6, 0.6], [0.5, -0.6, -0.6], [-0.5, -0.6, 0.6], [-0.5, -0.6, -0.6]];
	legPositions.forEach(pos => {
		const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.8), legMat);
		leg.position.set(...pos);
		group.add(leg);
	});

	group.add(body, head, eye1, eye2, tail);
	body.castShadow = true;

	// Start invisible (camouflaged) - position well above grass layer
	group.visible = false;
	group.position.set(x, y + 10, 0);
	scene.add(group);

	entities.push({
		type: 'ENEMY',
		enemyType: 'NEWTRON',
		variant: variant, // 'blue' shoots missile, 'green' shoots projectile
		mesh: group,
		startX: x,
		startY: y,
		detectionRange: 80, // How close player needs to be to trigger appearance
		revealed: false,
		revealTimer: 0,
		attackTimer: 0,
		alive: true
	});
}

// Crabmeat - Crab robot that shoots projectiles from claws
function createCrabmeat(x, y) {
	const group = new THREE.Group();

	// Body - crab shell
	const body = new THREE.Mesh(
		new THREE.SphereGeometry(1.5, 12, 8),
		new THREE.MeshStandardMaterial({ color: 0xff0000, metalness: 0.3 })
	);
	body.scale.set(1.2, 0.7, 1);

	// Claws
	const clawMat = new THREE.MeshStandardMaterial({ color: 0xff4444 });
	const leftClaw = new THREE.Group();
	const rightClaw = new THREE.Group();

	// Claw arms
	const armGeom = new THREE.BoxGeometry(1.5, 0.4, 0.4);
	const leftArm = new THREE.Mesh(armGeom, clawMat);
	const rightArm = new THREE.Mesh(armGeom, clawMat);
	leftArm.position.set(-0.75, 0, 0);
	rightArm.position.set(-0.75, 0, 0);

	// Pincer parts
	const pincerGeom = new THREE.BoxGeometry(0.6, 0.3, 0.5);
	const leftPincer1 = new THREE.Mesh(pincerGeom, clawMat);
	const leftPincer2 = new THREE.Mesh(pincerGeom, clawMat);
	const rightPincer1 = new THREE.Mesh(pincerGeom, clawMat);
	const rightPincer2 = new THREE.Mesh(pincerGeom, clawMat);
	leftPincer1.position.set(-1.5, 0.2, 0);
	leftPincer2.position.set(-1.5, -0.2, 0);
	rightPincer1.position.set(-1.5, 0.2, 0);
	rightPincer2.position.set(-1.5, -0.2, 0);

	leftClaw.add(leftArm, leftPincer1, leftPincer2);
	rightClaw.add(rightArm, rightPincer1, rightPincer2);

	leftClaw.position.set(-1.5, 0.3, 1.2);
	leftClaw.rotation.y = -0.5;
	rightClaw.position.set(-1.5, 0.3, -1.2);
	rightClaw.rotation.y = 0.5;

	// Eyes on stalks
	const eyeStalkMat = new THREE.MeshStandardMaterial({ color: 0x666666 });
	const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 0.3 });

	const leftStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8), eyeStalkMat);
	const rightStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8), eyeStalkMat);
	leftStalk.position.set(0.8, 0.8, 0.4);
	rightStalk.position.set(0.8, 0.8, -0.4);

	const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.2), eyeMat);
	const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.2), eyeMat);
	leftEye.position.set(0.8, 1.3, 0.4);
	rightEye.position.set(0.8, 1.3, -0.4);

	// Legs
	const legMat = new THREE.MeshStandardMaterial({ color: 0xcc0000 });
	for (let i = 0; i < 3; i++) {
		const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 1), legMat);
		const rightLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 1), legMat);
		leftLeg.position.set(-0.3 + i * 0.5, -0.8, 1.3);
		rightLeg.position.set(-0.3 + i * 0.5, -0.8, -1.3);
		leftLeg.rotation.x = 0.3;
		rightLeg.rotation.x = -0.3;
		group.add(leftLeg, rightLeg);
	}

	group.add(body, leftClaw, rightClaw, leftStalk, rightStalk, leftEye, rightEye);
	body.castShadow = true;

	// Position well above grass layer
	group.position.set(x, y + 10, 0);
	scene.add(group);

	entities.push({
		type: 'ENEMY',
		enemyType: 'CRABMEAT',
		mesh: group,
		startX: x,
		range: 10,
		dir: 1,
		speed: 3,
		attackCooldown: 0,
		alive: true
	});
}

// ---- Helper: Create an OPEN GHZ loop (see-through design) ----
function createLoop(x, groundY, radius = PHYS.loopRadius) {
	const group = new THREE.Group();
	const trackWidth = 4; // Width of the running track
	const trackThickness = 2; // How thick each track piece is
	const segments = 32; // Number of track segments around the loop

	// Materials for the checkered track - classic GHZ colors
	const trackMat1 = new THREE.MeshStandardMaterial({
		color: 0xE8A040, // Light orange-brown
		roughness: 0.6
	});
	const trackMat2 = new THREE.MeshStandardMaterial({
		color: 0xB06020, // Dark orange-brown
		roughness: 0.6
	});

	// Rail material
	const railMat = new THREE.MeshStandardMaterial({
		color: 0x8B4513,
		metalness: 0.4,
		roughness: 0.5
	});

	// Create the loop as curved track segments
	// The loop is a full circle - we split into FRONT (bottom half) and BACK (top half)
	// FRONT = angles from -PI/2 to PI/2 (bottom semicircle) - renders IN FRONT of player
	// BACK = angles from PI/2 to 3*PI/2 (top semicircle) - renders BEHIND player

	const frontGroup = new THREE.Group();
	const backGroup = new THREE.Group();

	// Create track segments
	for (let i = 0; i < segments; i++) {
		const angle = (i / segments) * Math.PI * 2;
		const nextAngle = ((i + 1) / segments) * Math.PI * 2;
		const midAngle = (angle + nextAngle) / 2;

		// Position on the circle
		const cx = Math.cos(midAngle) * radius;
		const cy = Math.sin(midAngle) * radius;

		// Create a curved segment (approximated with a box)
		const segLength = (2 * Math.PI * radius) / segments;
		const segGeom = new THREE.BoxGeometry(segLength * 1.05, trackThickness, trackWidth);
		const segMat = (i % 2 === 0) ? trackMat1 : trackMat2;
		const segment = new THREE.Mesh(segGeom, segMat);

		// Position and rotate to follow the curve
		segment.position.set(cx, cy, 0);
		segment.rotation.z = midAngle; // Tangent to circle

		segment.castShadow = true;
		segment.receiveShadow = true;

		// Top half goes to back group (player runs behind it)
		// Top half = angles roughly between PI*0.1 and PI*0.9 (upper arc)
		if (midAngle > Math.PI * 0.1 && midAngle < Math.PI * 0.9) {
			backGroup.add(segment);
		} else {
			frontGroup.add(segment);
		}
	}

	// Add inner and outer rails (thin torus rings)
	const innerRadius = radius - trackWidth / 2 - 0.3;
	const outerRadius = radius + trackWidth / 2 + 0.3;

	// Full inner rail
	const innerRail = new THREE.Mesh(
		new THREE.TorusGeometry(innerRadius, 0.6, 8, 64),
		railMat
	);
	innerRail.castShadow = true;

	// Full outer rail
	const outerRail = new THREE.Mesh(
		new THREE.TorusGeometry(outerRadius, 0.6, 8, 64),
		railMat
	);
	outerRail.castShadow = true;

	// Add rails to both groups (they span the whole loop)
	// We'll add copies - one set slightly forward, one slightly back
	const innerRailFront = innerRail.clone();
	const outerRailFront = outerRail.clone();
	innerRailFront.position.z = trackWidth / 2 + 0.5;
	outerRailFront.position.z = trackWidth / 2 + 0.5;
	frontGroup.add(innerRailFront);
	frontGroup.add(outerRailFront);

	const innerRailBack = innerRail.clone();
	const outerRailBack = outerRail.clone();
	innerRailBack.position.z = -trackWidth / 2 - 0.5;
	outerRailBack.position.z = -trackWidth / 2 - 0.5;
	backGroup.add(innerRailBack);
	backGroup.add(outerRailBack);

	// Set render order for depth layering
	frontGroup.traverse(obj => { if (obj.isMesh) obj.renderOrder = 10; });
	backGroup.traverse(obj => { if (obj.isMesh) obj.renderOrder = -10; });

	// Assemble the loop
	group.add(backGroup);
	group.add(frontGroup);
	group.position.set(x, groundY + radius, 0);
	scene.add(group);

	// Invisible trigger zone at the LEFT side of the loop (entry point)
	const loopTrigger = new THREE.Mesh(
		new THREE.BoxGeometry(15, 12, 15),
		new THREE.MeshBasicMaterial({ visible: false })
	);
	loopTrigger.position.set(x - radius - 2, groundY + 6, 0);
	loopTrigger.userData = {
		type: "LOOP",
		centerX: x,
		centerY: groundY + radius,
		radius: radius
	};
	scene.add(loopTrigger);
	loopMeshes.push(loopTrigger);

	// Store loop object for reference
	const loopData = {
		group,
		backGroup,
		frontGroup,
		centerX: x,
		centerY: groundY + radius,
		radius,
		trigger: loopTrigger
	};
	loopObjects.push(loopData);

	return loopData;
}

// ---- Helper: Create GHZ rock/cliff decoration with collision ----
function createRockFormation(x, y, width, height, addSpring = true) {
	const group = new THREE.Group();

	// Main rock body - this will be solid for collision
	const rockGeom = new THREE.BoxGeometry(width, height, 20);
	const rockMat = new THREE.MeshStandardMaterial({ map: Textures.checkered });
	const rock = new THREE.Mesh(rockGeom, rockMat);
	rock.position.set(x, y + height / 2, 0);
	rock.castShadow = true;
	rock.receiveShadow = true;
	scene.add(rock);
	levelMeshes.push(rock); // Add to collision detection!

	// Grass top
	const grassTopGeom = new THREE.BoxGeometry(width + 2, 3, 22);
	const grassTopMat = new THREE.MeshStandardMaterial({ map: Textures.grass });
	const grassTop = new THREE.Mesh(grassTopGeom, grassTopMat);
	grassTop.position.set(x, y + height + 1.5, 0);
	grassTop.receiveShadow = true;
	scene.add(grassTop);
	levelMeshes.push(grassTop); // Add grass top for collision too

	// Add invisible wall barriers on the sides to prevent walking through
	const barrierHeight = height + 10;
	const leftBarrier = new THREE.Mesh(
		new THREE.BoxGeometry(2, barrierHeight, 20),
		new THREE.MeshBasicMaterial({ visible: false })
	);
	leftBarrier.position.set(x - width / 2 - 1, y + barrierHeight / 2, 0);
	scene.add(leftBarrier);
	levelMeshes.push(leftBarrier);

	const rightBarrier = new THREE.Mesh(
		new THREE.BoxGeometry(2, barrierHeight, 20),
		new THREE.MeshBasicMaterial({ visible: false })
	);
	rightBarrier.position.set(x + width / 2 + 1, y + barrierHeight / 2, 0);
	scene.add(rightBarrier);
	levelMeshes.push(rightBarrier);

	// Add a yellow spring at the base of the rock so player can bounce up
	if (addSpring) {
		createSpring(x - width / 2 - 4, y, 'yellow');
	}

	return group;
}

// ---- Helper: Background rock decoration (no collision, just visual) ----
function createBackgroundRock(x, y, width, height) {
	// Main rock body - positioned in background, NO collision
	const rockGeom = new THREE.BoxGeometry(width, height, 10);
	const rockMat = new THREE.MeshStandardMaterial({ map: Textures.checkered });
	const rock = new THREE.Mesh(rockGeom, rockMat);
	rock.position.set(x, y + height / 2, -20); // Far back in Z
	rock.castShadow = true;
	rock.receiveShadow = true;
	scene.add(rock);

	// Grass top
	const grassTopGeom = new THREE.BoxGeometry(width + 2, 3, 12);
	const grassTopMat = new THREE.MeshStandardMaterial({ map: Textures.grass });
	const grassTop = new THREE.Mesh(grassTopGeom, grassTopMat);
	grassTop.position.set(x, y + height + 1.5, -20);
	grassTop.receiveShadow = true;
	scene.add(grassTop);
}

// ---- Helper: Create wooden bridge (GHZ iconic element) ----
function createWoodenBridge(x, y, length, segmentCount = 8) {
	const group = new THREE.Group();
	const segmentWidth = length / segmentCount;
	const bridgeMat = new THREE.MeshStandardMaterial({
		color: 0x8B4513,
		roughness: 0.9
	});

	// Create bridge segments
	for (let i = 0; i < segmentCount; i++) {
		const plank = new THREE.Mesh(
			new THREE.BoxGeometry(segmentWidth - 0.5, 2, 12),
			bridgeMat
		);
		plank.position.set(x + i * segmentWidth + segmentWidth / 2, y, 0);
		plank.castShadow = true;
		plank.receiveShadow = true;
		scene.add(plank);
		collisionLayers.foreground.push(plank);
	}

	// Support posts
	const postMat = new THREE.MeshStandardMaterial({ color: 0x654321 });
	const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, 15), postMat);
	leftPost.position.set(x, y - 7, 0);
	leftPost.castShadow = true;
	scene.add(leftPost);

	const rightPost = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, 15), postMat);
	rightPost.position.set(x + length, y - 7, 0);
	rightPost.castShadow = true;
	scene.add(rightPost);

	return group;
}

// ---- Helper: Create S-tunnel (underground section - purely decorative, no layer switching for now) ----
function createSTunnel(x, y, width, height) {
	// Create a visual tunnel that the player runs THROUGH (not behind)
	// This is a simplified version - just decorative arches
	const tunnelMat = new THREE.MeshStandardMaterial({
		map: Textures.checkered,
		side: THREE.DoubleSide
	});

	// Background decoration wall - FAR in the background, not blocking anything
	const backWall = new THREE.Mesh(
		new THREE.BoxGeometry(width, height, 5),
		tunnelMat
	);
	backWall.position.set(x + width / 2, y + height / 2, -25); // Far back, purely decorative
	backWall.castShadow = true;
	scene.add(backWall);

	// Decorative arch at entrance
	const archMat = new THREE.MeshStandardMaterial({ color: 0x8B4513 });
	const archGeom = new THREE.TorusGeometry(8, 2, 8, 16, Math.PI);

	const entryArch = new THREE.Mesh(archGeom, archMat);
	entryArch.position.set(x, y + 8, -12);
	entryArch.rotation.x = Math.PI / 2;
	scene.add(entryArch);

	const exitArch = new THREE.Mesh(archGeom, archMat);
	exitArch.position.set(x + width, y + 8, -12);
	exitArch.rotation.x = Math.PI / 2;
	scene.add(exitArch);

	// Add some pillars for visual interest
	const pillarMat = new THREE.MeshStandardMaterial({ map: Textures.checkered });
	for (let i = 0; i < 3; i++) {
		const pillar = new THREE.Mesh(
			new THREE.CylinderGeometry(1.5, 2, 20, 8),
			pillarMat
		);
		pillar.position.set(x + (i + 1) * width / 4, y + 10, -18);
		pillar.castShadow = true;
		scene.add(pillar);
	}
}

// ---- Helper: Create background checkered wall (GHZ decoration) ----
function createBackgroundWall(x, y, width, height) {
	const wall = new THREE.Mesh(
		new THREE.BoxGeometry(width, height, 5),
		new THREE.MeshStandardMaterial({ map: Textures.checkered })
	);
	wall.position.set(x + width / 2, y + height / 2, -15);
	wall.castShadow = true;
	scene.add(wall);
}

// ---- Level Generation: Green Hill Zone Act 1 (Faithful Approximation) ----
function createGHZLevel() {
	// =========================================================================
	// GREEN HILL ZONE ACT 1 - ACCURATE RECREATION
	// Based on the original Sonic the Hedgehog (1991) level layout
	// Features: Multiple routes (upper/middle/lower), loops, bridges, S-tubes
	// =========================================================================

	// ===== SECTION 1: Starting Area (0-300) =====
	// Flat starting plateau - first Motobug encounter, 3 rings at start
	const section1 = [
		{x: -50, y: 0}, {x: 0, y: 0}, {x: 50, y: 0}, {x: 100, y: 0},
		{x: 150, y: 0}, {x: 200, y: 0}, {x: 250, y: 0}, {x: 300, y: 0}
	];
	createTerrainMesh(section1, 40, 20);

	// ===== SECTION 2: First Hill Rise (300-500) =====
	// Gradual incline leading to first decision point
	// Super Ring monitor at top of hill
	const section2 = [
		{x: 300, y: 0}, {x: 350, y: 4}, {x: 400, y: 10}, {x: 450, y: 16},
		{x: 500, y: 20}, {x: 550, y: 20}
	];
	createTerrainMesh(section2, 40, 20);

	// ===== SECTION 3: First Tree and Bridge Area (500-800) =====
	// This is where the path splits - upper route via spring, lower via ground
	// First tree with yellow spring leads to invincibility monitor
	// Chopper enemy under the bridge

	// Main ground path (middle route)
	const section3ground = [
		{x: 550, y: 20}, {x: 600, y: 18}, {x: 650, y: 14}, {x: 700, y: 10},
		{x: 750, y: 8}, {x: 800, y: 8}
	];
	createTerrainMesh(section3ground, 40, 20);

	// Bridge over water/pit area
	createWoodenBridge(680, 10, 100, 8);

	// Water under bridge
	const water1 = new THREE.Mesh(
		new THREE.PlaneGeometry(150, 80),
		new THREE.MeshStandardMaterial({
			map: Textures.water,
			transparent: true,
			opacity: 0.7,
			side: THREE.DoubleSide
		})
	);
	water1.position.set(730, -15, 5);
	water1.rotation.x = -Math.PI / 2;
	scene.add(water1);

	// Upper platform (accessed via spring in tree)
	const upperPlatform1 = new THREE.Mesh(
		new THREE.BoxGeometry(30, 3, 15),
		new THREE.MeshStandardMaterial({ map: Textures.grass })
	);
	upperPlatform1.position.set(620, 35, 0);
	upperPlatform1.castShadow = true;
	scene.add(upperPlatform1);
	levelMeshes.push(upperPlatform1);

	// ===== SECTION 4: Crumbling Cliffs & Checkpoint (800-1100) =====
	// Descending terrain with crumbling ledges, checkpoint lamppost
	const section4 = [
		{x: 800, y: 8}, {x: 850, y: 5}, {x: 900, y: 2}, {x: 950, y: 0},
		{x: 1000, y: 0}, {x: 1050, y: 0}, {x: 1100, y: 0}
	];
	createTerrainMesh(section4, 40, 20);

	// Crumbling platforms (visual decoration - they're challenging to implement properly)
	for (let i = 0; i < 3; i++) {
		const crumble = new THREE.Mesh(
			new THREE.BoxGeometry(15, 3, 12),
			new THREE.MeshStandardMaterial({ map: Textures.checkered })
		);
		crumble.position.set(820 + i * 25, 15 + i * 5, 0);
		crumble.castShadow = true;
		scene.add(crumble);
		levelMeshes.push(crumble);
	}

	// ===== SECTION 5: First Loop-de-Loop (1100-1450) =====
	// Flat continuous terrain through the entire loop area - NO GAPS!
	const section5 = [
		{x: 1100, y: 0}, {x: 1150, y: 0}, {x: 1200, y: 0}, {x: 1250, y: 0},
		{x: 1280, y: 0}, {x: 1300, y: 0}, {x: 1320, y: 0}, {x: 1350, y: 0},
		{x: 1380, y: 0}, {x: 1400, y: 0}, {x: 1450, y: 0}
	];
	createTerrainMesh(section5, 40, 20);

	// THE LOOP - iconic first loop-de-loop (player runs through this)
	createLoop(1300, 0, 20);

	// ===== SECTION 6: Half-Pipe / Natural Bowl (1450-1700) =====
	// Trapezoidal ring formation area, natural valley shape
	const section6 = [
		{x: 1450, y: 0}, {x: 1500, y: -8}, {x: 1550, y: -12}, {x: 1600, y: -12},
		{x: 1650, y: -8}, {x: 1700, y: 0}
	];
	createTerrainMesh(section6, 40, 20);

	// ===== SECTION 7: S-Tube / Tunnel Section (1700-2000) =====
	// Rolling tube that curves - player automatically rolls through
	// Lower route goes underground, upper route goes over

	// Main terrain continues above
	const section7upper = [
		{x: 1700, y: 0}, {x: 1750, y: 5}, {x: 1800, y: 10}, {x: 1850, y: 12},
		{x: 1900, y: 10}, {x: 1950, y: 5}, {x: 2000, y: 0}
	];
	createTerrainMesh(section7upper, 40, 20);

	// Underground/lower route terrain
	const section7lower = [
		{x: 1700, y: -20}, {x: 1750, y: -20}, {x: 1800, y: -20}, {x: 1850, y: -20},
		{x: 1900, y: -20}, {x: 1950, y: -18}, {x: 2000, y: -15}
	];
	createTerrainMesh(section7lower, 30, 15);

	// S-Tube visual (decorative tunnel entrance)
	createSTunnel(1720, 0, 180, 20);

	// Ramp connecting lower route back up
	const rampUp = [
		{x: 2000, y: -15}, {x: 2050, y: -8}, {x: 2100, y: 0}
	];
	createTerrainMesh(rampUp, 30, 15);

	// ===== SECTION 8: Second Loop Area (2000-2350) =====
	// Elevated section with second loop - continuous terrain NO GAPS
	const section8 = [
		{x: 2000, y: 0}, {x: 2050, y: 3}, {x: 2100, y: 8}, {x: 2150, y: 10},
		{x: 2180, y: 10}, {x: 2200, y: 10}, {x: 2220, y: 10}, {x: 2250, y: 10},
		{x: 2280, y: 10}, {x: 2300, y: 10}, {x: 2350, y: 10}
	];
	createTerrainMesh(section8, 40, 20);

	// Second Loop (positioned on the terrain at y=10)
	createLoop(2200, 10, 18);

	// ===== SECTION 9: Final Descent to Goal (2350-2700) =====
	// Downhill sprint to the finish - connects smoothly from section 8
	const section9 = [
		{x: 2350, y: 10}, {x: 2400, y: 8}, {x: 2450, y: 5}, {x: 2500, y: 2},
		{x: 2550, y: 0}, {x: 2600, y: 0}, {x: 2650, y: 0}, {x: 2700, y: 0}
	];
	createTerrainMesh(section9, 40, 20);

	// ===== DECORATIONS =====
	// Palm trees - scattered throughout, more dense at start
	const treePositions = [
		40, 90, 160, 280, 380, 520, 650, 780, 920, 1050, 1180,
		1450, 1580, 1750, 1920, 2080, 2250, 2420, 2550
	];
	treePositions.forEach(x => {
		const baseY = getTerrainHeightAt(x);
		createPalmTree(x + (Math.random() - 0.5) * 15, baseY);
	});

	// Sunflowers - ground decoration
	const sunflowerPositions = [
		30, 80, 140, 220, 350, 480, 620, 760, 950, 1120, 1350,
		1520, 1680, 1900, 2050, 2200, 2380, 2520
	];
	sunflowerPositions.forEach(x => {
		const baseY = getTerrainHeightAt(x);
		createSunflower(x + (Math.random() - 0.5) * 8, baseY);
	});

	// Background checkered walls for depth
	createBackgroundWall(80, 0, 120, 25);
	createBackgroundWall(350, 5, 100, 30);
	createBackgroundWall(900, 0, 150, 25);
	createBackgroundWall(1500, -15, 180, 35);
	createBackgroundWall(2100, 5, 150, 30);

	// ===== SPRINGS (Accurate Placements) =====
	// First tree spring - launches to upper route
	createSpring(580, 20, 'yellow');
	// Pre-loop speed boost
	createSpring(1150, 0, 'red');
	// In half-pipe
	createSpring(1550, -12, 'yellow');
	// Exit from lower route
	createSpring(2050, -10, 'red');
	// Pre-second-loop
	createSpring(2120, 10, 'yellow');
	// Final stretch
	createSpring(2450, 0, 'yellow');

	// ===== SPIKES (Hazards) - More challenging placement =====
	// Near first hill - punishes careless running
	createSpikes(420, 14);
	// After first hill descent
	createSpikes(580, 18);
	// After bridge
	createSpikes(820, 5);
	// Before loop area
	createSpikes(1020, 0);
	// In half-pipe (lower risk area)
	createSpikes(1520, -10);
	createSpikes(1580, -10);
	createSpikes(1640, -10);
	// Near S-tube
	createSpikes(1820, 8);
	// After second loop (moved away from loop entrance)
	createSpikes(2320, 10);
	// Final stretch - spike gauntlet
	createSpikes(2420, 0);
	createSpikes(2480, 0);
	createSpikes(2540, 0);

	// ===== ENEMIES (More challenging - Accurate to harder GHZ) =====
	// MOTOBUGS - First enemy type, patrols on ground
	createMotobug(120, 0);  // First enemy in game!
	createMotobug(250, 0);  // Second early enemy
	createMotobug(380, 12); // On first hill
	createMotobug(520, 18); // Top of first hill
	createMotobug(850, 0);  // After bridge section
	createMotobug(980, 0);  // Before loop
	createMotobug(1050, 0); // Before loop
	createMotobug(1650, -10); // In lower section
	createMotobug(1950, 5); // After S-tube
	createMotobug(2150, 8); // Before second loop
	createMotobug(2350, 8); // Near end

	// CHOPPERS - Under bridges, jump up to attack
	createChopper(680, 8);   // Under first bridge
	createChopper(730, 8);   // Under first bridge
	createChopper(780, 8);   // Under first bridge
	createChopper(1080, 5);  // Second bridge area
	createChopper(1130, 5);  // Second bridge area

	// BUZZ BOMBERS - Flying enemies (more aggressive placement)
	createBuzzBomber(200, 30);  // Very early warning
	createBuzzBomber(300, 35);  // Early game, above first hill
	createBuzzBomber(480, 40);  // During climb
	createBuzzBomber(620, 45);  // Above upper platform
	createBuzzBomber(900, 28);  // After bridge
	createBuzzBomber(1000, 30); // Before loop area
	createBuzzBomber(1400, 25); // Half-pipe area
	createBuzzBomber(1750, 35); // Above S-tube section
	createBuzzBomber(2100, 32); // Before second loop
	createBuzzBomber(2400, 30); // Near end

	// CRABMEAT - Shoots projectiles (more)
	createCrabmeat(600, 18);  // On first hill
	createCrabmeat(950, 0);   // Checkpoint area
	createCrabmeat(1200, 0);  // After loop
	createCrabmeat(1900, 8);  // Before second loop
	createCrabmeat(2250, 10); // Late game
	createCrabmeat(2500, 0);  // Final stretch

	// NEWTRON - Camouflaged, appears when close (sneaky placements)
	createNewtron(450, 16, 'green'); // On hill slope
	createNewtron(780, 15, 'blue');  // On cliff edge
	createNewtron(1150, 5, 'green'); // After first loop
	createNewtron(1680, 5, 'green'); // Near S-tube entrance
	createNewtron(2050, 8, 'blue');  // Before second loop

	// ===== FLOATING PLATFORMS =====
	// Moving platform over water
	const platform1 = new THREE.Mesh(
		new THREE.BoxGeometry(14, 3, 12),
		new THREE.MeshStandardMaterial({ map: Textures.grass })
	);
	platform1.castShadow = true;
	platform1.receiveShadow = true;
	scene.add(platform1);
	entities.push({
		type: 'PLATFORM',
		mesh: platform1,
		startX: 700,
		startY: 25,
		range: 25,
		speed: 2,
		alive: true
	});

	// Platform in half-pipe area (helps access upper route)
	const platform2 = new THREE.Mesh(
		new THREE.BoxGeometry(12, 3, 10),
		new THREE.MeshStandardMaterial({ map: Textures.grass })
	);
	platform2.castShadow = true;
	scene.add(platform2);
	entities.push({
		type: 'PLATFORM',
		mesh: platform2,
		startX: 1580,
		startY: 15,
		range: 20,
		speed: 1.8,
		alive: true
	});

	// Platform before second loop
	const platform3 = new THREE.Mesh(
		new THREE.BoxGeometry(10, 2, 10),
		new THREE.MeshStandardMaterial({ map: Textures.grass })
	);
	platform3.castShadow = true;
	scene.add(platform3);
	entities.push({
		type: 'PLATFORM',
		mesh: platform3,
		startX: 2150,
		startY: 30,
		range: 15,
		speed: 2.2,
		alive: true
	});

	// ===== GOAL POST =====
	const pole = new THREE.Mesh(
		new THREE.CylinderGeometry(0.5, 0.5, 20),
		new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.8 })
	);
	pole.position.set(finishX, 13, 0);
	pole.castShadow = true;
	scene.add(pole);

	const signBoard = new THREE.Mesh(
		new THREE.BoxGeometry(10, 6, 0.5),
		new THREE.MeshStandardMaterial({ color: 0x0066FF })
	);
	signBoard.position.set(finishX, 20, 0);
	scene.add(signBoard);

	// "GOAL" text on sign (simple)
	const goalText = new THREE.Mesh(
		new THREE.BoxGeometry(8, 4, 0.6),
		new THREE.MeshStandardMaterial({ color: 0xFFFF00 })
	);
	goalText.position.set(finishX, 20, 0.3);
	scene.add(goalText);

	// ===== RINGS (225 total - accurate to original) =====
	// Starting area - 3 rings at very start
	placeRingLine(20, 5, 60, 5, 3);

	// Path to first hill
	placeRingLine(100, 5, 250, 5, 8);

	// First hill climb
	placeRingLine(320, 8, 450, 20, 10);

	// Top of first hill (arc formation)
	placeRingArc(500, 22, 8, 6, Math.PI * 0.7);

	// Upper route rings (bonus for taking harder path)
	placeRingLine(600, 38, 680, 38, 6);

	// Bridge area
	placeRingLine(680, 15, 780, 15, 8);

	// Post-bridge descent
	placeRingLine(820, 10, 950, 5, 8);

	// Pre-loop rings
	placeRingLine(1100, 5, 1250, 5, 12);

	// Half-pipe trapezoidal formation (iconic ring placement)
	placeRingLine(1480, 0, 1520, -8, 5);
	placeRingLine(1520, -8, 1580, -10, 8);
	placeRingLine(1580, -10, 1620, -8, 5);
	placeRingLine(1620, -8, 1660, 0, 5);

	// S-tube upper route
	placeRingLine(1720, 8, 1880, 12, 10);

	// Lower route secret rings (30 ring bonus area)
	placeRingLine(1720, -18, 1950, -18, 15);

	// Before second loop
	placeRingLine(2050, 5, 2150, 12, 8);

	// After second loop / final stretch
	placeRingLine(2320, 12, 2450, 5, 10);

	// Final rings before goal
	placeRingLine(2500, 5, 2580, 5, 8);
}

// Helper to estimate terrain height at a given X (approximate)
// Updated for accurate GHZ Act 1 layout
function getTerrainHeightAt(x) {
	// Section 1: Starting area (0-300) - flat
	if (x < 300) return 0;
	// Section 2: First hill (300-550)
	if (x < 500) return Math.min(20, (x - 300) * 0.1);
	if (x < 550) return 20;
	// Section 3: Descent to bridge (550-800)
	if (x < 700) return Math.max(8, 20 - (x - 550) * 0.08);
	if (x < 800) return 8;
	// Section 4: After bridge (800-1100)
	if (x < 950) return Math.max(0, 8 - (x - 800) * 0.053);
	if (x < 1100) return 0;
	// Section 5: Loop area (1100-1450) - flat
	if (x < 1450) return 0;
	// Section 6: Half-pipe (1450-1700)
	if (x < 1550) return Math.max(-12, -(x - 1450) * 0.12);
	if (x < 1650) return -12;
	if (x < 1700) return Math.min(0, -12 + (x - 1650) * 0.24);
	// Section 7: S-tube area (1700-2000)
	if (x < 1800) return Math.min(10, (x - 1700) * 0.1);
	if (x < 1900) return 10 + Math.sin((x - 1800) * 0.03) * 2;
	if (x < 2000) return Math.max(0, 10 - (x - 1900) * 0.1);
	// Section 8: Second loop area (2000-2300)
	if (x < 2100) return Math.min(10, (x - 2000) * 0.1);
	if (x < 2300) return 10;
	// Section 9: Final descent (2300-2700)
	if (x < 2500) return Math.max(0, 10 - (x - 2300) * 0.05);
	return 0;
}

// Helper to place rings in a line
function placeRingLine(x1, y1, x2, y2, count) {
	for (let i = 0; i < count; i++) {
		const t = i / (count - 1);
		const r = makeRing();
		r.position.set(
			x1 + (x2 - x1) * t,
			y1 + (y2 - y1) * t,
			0
		);
		ringGroup.add(r);
	}
}

// Helper to place rings in an arc
function placeRingArc(cx, cy, radius, count, angle) {
	for (let i = 0; i < count; i++) {
		const a = -angle / 2 + (angle * i) / (count - 1);
		const r = makeRing();
		r.position.set(
			cx + Math.cos(a) * radius,
			cy + Math.sin(a) * radius + radius,
			0
		);
		ringGroup.add(r);
	}
}

// Item Monitor - TV boxes with power-ups (GHZ classic items)
function createItemMonitor(x, y, type = 'rings') {
	const group = new THREE.Group();

	// TV box body
	const body = new THREE.Mesh(
		new THREE.BoxGeometry(3, 3, 2),
		new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.3 })
	);

	// Screen
	let screenColor;
	switch (type) {
		case 'rings': screenColor = 0xFFD700; break;      // Gold for 10 rings
		case 'shield': screenColor = 0x00AAFF; break;     // Blue for shield
		case 'invincibility': screenColor = 0xFFFFFF; break; // White/sparkle
		case 'speed': screenColor = 0xFF4400; break;      // Red for speed shoes
		case 'life': screenColor = 0x0066FF; break;       // Blue (Sonic face)
		default: screenColor = 0xFFD700;
	}

	const screen = new THREE.Mesh(
		new THREE.BoxGeometry(2.2, 2.2, 0.5),
		new THREE.MeshStandardMaterial({
			color: screenColor,
			emissive: screenColor,
			emissiveIntensity: 0.3
		})
	);
	screen.position.z = 1;

	// Icon on screen (simplified)
	const icon = new THREE.Mesh(
		new THREE.SphereGeometry(0.6, 8, 8),
		new THREE.MeshStandardMaterial({
			color: screenColor,
			emissive: screenColor,
			emissiveIntensity: 0.5
		})
	);
	icon.position.z = 1.3;

	group.add(body, screen, icon);
	group.position.set(x, y + 5, 0);
	group.castShadow = true;
	scene.add(group);

	entities.push({
		type: 'MONITOR',
		monitorType: type,
		mesh: group,
		alive: true
	});
}

// Add item monitors to the level
function placeItemMonitors() {
	// Super Ring monitor - atop first hill
	createItemMonitor(480, 22, 'rings');

	// Invincibility - in first tree (upper route reward)
	createItemMonitor(620, 40, 'invincibility');

	// Shield - after bridge section
	createItemMonitor(880, 8, 'shield');

	// Extra life - secret area in half-pipe (lower route)
	createItemMonitor(1580, -8, 'life');

	// Speed shoes - before second loop
	createItemMonitor(2080, 12, 'speed');

	// Rings - final stretch
	createItemMonitor(2480, 5, 'rings');
}

createGHZLevel();
placeItemMonitors();

// =========================================================================
// GREEN HILL ZONE ACT 2 - With Eggman Boss Fight
// =========================================================================

function createGHZAct2() {
	// Clear existing level (for level transitions)
	// Note: In a full implementation, we'd properly dispose of meshes

	// ===== SECTION 1: Opening Bridge Area (0-400) =====
	// Act 2 starts with bridges over water - Choppers attack from below
	// Starting platform - continuous terrain up to bridge start
	const section1 = [
		{x: -50, y: 0}, {x: 0, y: 0}, {x: 50, y: 0}, {x: 100, y: 0}, {x: 150, y: 0}, {x: 170, y: 0}
	];
	createTerrainMesh(section1, 40, 20);

	// WATER POOL - under the wooden bridge
	const water1 = new THREE.Mesh(
		new THREE.PlaneGeometry(220, 80),
		new THREE.MeshStandardMaterial({
			color: 0x0066DD,
			transparent: true,
			opacity: 1.0,
			side: THREE.DoubleSide
		})
	);
	water1.position.set(280, -12, 0);
	water1.rotation.x = -Math.PI / 2;
	scene.add(water1);

	// Proper wooden bridge over water (using existing function)
	createWoodenBridge(175, 2, 200, 10);

	// Continue after bridge - landing platform (overlapping slightly for continuity)
	const section1b = [
		{x: 370, y: 0}, {x: 400, y: 3}, {x: 450, y: 6}, {x: 500, y: 10}
	];
	createTerrainMesh(section1b, 40, 20);

	// ===== SECTION 2: Platform Area (500-900) =====
	// Solid ground - no water here, just regular terrain (overlaps at x=500 for continuity)
	const section2 = [
		{x: 490, y: 10}, {x: 550, y: 8}, {x: 600, y: 5}, {x: 650, y: 2},
		{x: 700, y: 0}, {x: 750, y: 0}, {x: 800, y: 0}, {x: 850, y: 3}, {x: 900, y: 8}, {x: 910, y: 8}
	];
	createTerrainMesh(section2, 40, 20);

	// Moving platforms in this section
	for (let i = 0; i < 3; i++) {
		const platform = new THREE.Mesh(
			new THREE.BoxGeometry(12, 3, 10),
			new THREE.MeshStandardMaterial({ map: Textures.grass })
		);
		platform.castShadow = true;
		scene.add(platform);
		entities.push({
			type: 'PLATFORM',
			mesh: platform,
			startX: 580 + i * 100,
			startY: 15 + i * 5,
			range: 20,
			speed: 1.5 + i * 0.3,
			alive: true
		});
	}

	// ===== SECTION 3: Rotating Log Section (900-1300) =====
	// GHZ Act 2 famous rotating spike logs (overlaps at edges for continuity)
	const section3 = [
		{x: 890, y: 8}, {x: 950, y: 10}, {x: 1000, y: 10}, {x: 1050, y: 10},
		{x: 1100, y: 10}, {x: 1150, y: 10}, {x: 1200, y: 8}, {x: 1250, y: 5}, {x: 1300, y: 0}, {x: 1310, y: 0}
	];
	createTerrainMesh(section3, 40, 20);

	// Add rotating log hazards (visual representation)
	for (let i = 0; i < 2; i++) {
		const log = new THREE.Mesh(
			new THREE.CylinderGeometry(3, 3, 15, 12),
			new THREE.MeshStandardMaterial({ map: Textures.checkered })
		);
		log.rotation.z = Math.PI / 2;
		log.position.set(980 + i * 120, 18, 0);
		log.castShadow = true;
		scene.add(log);

		// Add spikes on log
		for (let j = 0; j < 6; j++) {
			const spike = new THREE.Mesh(
				new THREE.ConeGeometry(0.5, 2, 4),
				new THREE.MeshStandardMaterial({ color: 0xCCCCCC, metalness: 0.8 })
			);
			const angle = (j / 6) * Math.PI * 2;
			spike.position.set(980 + i * 120, 18 + Math.cos(angle) * 3, Math.sin(angle) * 3);
			spike.rotation.z = -angle;
			scene.add(spike);
		}

		entities.push({
			type: 'ROTATING_LOG',
			mesh: log,
			x: 980 + i * 120,
			y: 18,
			rotationSpeed: 2,
			alive: true
		});
	}

	// ===== SECTION 4: Waterfall Section (1300-1700) =====
	// Hidden areas behind waterfalls (overlaps at edges for continuity)
	const section4 = [
		{x: 1290, y: 0}, {x: 1350, y: -5}, {x: 1400, y: -8}, {x: 1450, y: -8},
		{x: 1500, y: -5}, {x: 1550, y: 0}, {x: 1600, y: 5}, {x: 1650, y: 10}, {x: 1700, y: 10}, {x: 1710, y: 10}
	];
	createTerrainMesh(section4, 40, 20);

	// Waterfall visual
	const waterfallGeom = new THREE.PlaneGeometry(30, 60);
	const waterfallMat = new THREE.MeshStandardMaterial({
		color: 0x66CCFF,
		transparent: true,
		opacity: 0.6,
		side: THREE.DoubleSide
	});
	const waterfall = new THREE.Mesh(waterfallGeom, waterfallMat);
	waterfall.position.set(1450, 20, -5);
	scene.add(waterfall);

	// Second water area
	const water2 = new THREE.Mesh(
		new THREE.PlaneGeometry(250, 80),
		new THREE.MeshStandardMaterial({
			map: Textures.water,
			transparent: true,
			opacity: 0.7,
			side: THREE.DoubleSide
		})
	);
	water2.position.set(1425, -25, 5);
	water2.rotation.x = -Math.PI / 2;
	scene.add(water2);

	// ===== SECTION 5: Double Loop Section (1700-2200) =====
	// Smooth descent to loop area then flat for both loops (overlaps at edges for continuity)
	const section5 = [
		{x: 1690, y: 10}, {x: 1750, y: 7}, {x: 1800, y: 4}, {x: 1850, y: 2}, {x: 1900, y: 0},
		{x: 2000, y: 0}, {x: 2200, y: 0}, {x: 2210, y: 0}
	];
	createTerrainMesh(section5, 40, 20);

	// Loop 1 - positioned on flat ground
	createLoop(1950, 3, 18);

	// Loop 2 - positioned on flat ground
	createLoop(2100, 3, 16);

	// ===== SECTION 6: Final Stretch to Boss (2200-2700) =====
	// (overlaps at edges for continuity with section 5 and boss arena)
	const section6 = [
		{x: 2190, y: 0}, {x: 2250, y: 2}, {x: 2300, y: 5}, {x: 2350, y: 8},
		{x: 2400, y: 10}, {x: 2500, y: 10}, {x: 2600, y: 10}, {x: 2700, y: 10}, {x: 2720, y: 10}
	];
	createTerrainMesh(section6, 40, 20);

	// ===== SECTION 7: Boss Arena (2700-3100) =====
	// Floating platforms over water for Eggman fight

	// WATER POOL for boss arena - clearly visible
	const bossWater = new THREE.Mesh(
		new THREE.PlaneGeometry(500, 80),
		new THREE.MeshStandardMaterial({
			color: 0x0055CC,
			transparent: true,
			opacity: 1.0,
			side: THREE.DoubleSide
		})
	);
	bossWater.position.set(2900, -5, 0);
	bossWater.rotation.x = -Math.PI / 2;
	scene.add(bossWater);

	// Floating bridge platforms for boss arena (with gaps to see water)
	for (let i = 0; i < 5; i++) {
		const bossPlat = new THREE.Mesh(
			new THREE.BoxGeometry(60, 8, 30),
			new THREE.MeshStandardMaterial({ map: Textures.checkered })
		);
		bossPlat.position.set(2720 + i * 80, 8, 0);
		bossPlat.castShadow = true;
		bossPlat.receiveShadow = true;
		scene.add(bossPlat);
		levelMeshes.push(bossPlat);

		// Grass top
		const grassTop = new THREE.Mesh(
			new THREE.BoxGeometry(62, 2, 32),
			new THREE.MeshStandardMaterial({ map: Textures.grass })
		);
		grassTop.position.set(2720 + i * 80, 13, 0);
		scene.add(grassTop);
	}

	// Boss arena walls (invisible barriers)
	const leftWall = new THREE.Mesh(
		new THREE.BoxGeometry(5, 50, 20),
		new THREE.MeshBasicMaterial({ visible: false })
	);
	leftWall.position.set(2720, 30, 0);
	scene.add(leftWall);
	levelMeshes.push(leftWall);

	const rightWall = new THREE.Mesh(
		new THREE.BoxGeometry(5, 50, 20),
		new THREE.MeshBasicMaterial({ visible: false })
	);
	rightWall.position.set(3080, 30, 0);
	scene.add(rightWall);
	levelMeshes.push(rightWall);

	// ===== DECORATIONS =====
	const treePositions = [
		30, 100, 420, 520, 850, 950, 1150, 1350, 1550, 1750, 2000, 2250, 2450
	];
	treePositions.forEach(x => {
		const baseY = getTerrainHeightAtAct2(x);
		createPalmTree(x + (Math.random() - 0.5) * 15, baseY);
	});

	const sunflowerPositions = [
		50, 150, 450, 650, 920, 1100, 1400, 1600, 1850, 2100, 2350, 2550
	];
	sunflowerPositions.forEach(x => {
		const baseY = getTerrainHeightAtAct2(x);
		createSunflower(x + (Math.random() - 0.5) * 8, baseY);
	});

	// Background walls
	createBackgroundWall(100, 0, 150, 30);
	createBackgroundWall(600, 0, 200, 35);
	createBackgroundWall(1000, 5, 180, 30);
	createBackgroundWall(1500, -10, 200, 40);
	createBackgroundWall(2000, 0, 180, 30);
	createBackgroundWall(2800, 5, 300, 40); // Boss arena background

	// ===== SPRINGS =====
	createSpring(180, 0, 'yellow');
	createSpring(500, 10, 'red');
	createSpring(850, 0, 'yellow');
	createSpring(1250, 5, 'red');
	createSpring(1700, 10, 'yellow');
	createSpring(2150, 0, 'red');

	// ===== SPIKES (More hazards for Act 2) =====
	createSpikes(350, 0);
	createSpikes(550, 5);
	createSpikes(650, 0);
	createSpikes(850, 5);
	createSpikes(1050, 10);
	createSpikes(1250, 5);
	createSpikes(1400, -5);
	createSpikes(1600, 8);
	createSpikes(1850, 5);
	createSpikes(2050, 0);
	createSpikes(2200, 5);
	// No spikes near boss arena

	// ===== ENEMIES (Harder Act 2) =====
	// Motobugs - more frequent
	createMotobug(80, 0);
	createMotobug(200, 0);
	createMotobug(400, 5);
	createMotobug(600, 5);
	createMotobug(720, 0);
	createMotobug(920, 5);
	createMotobug(1180, 10);
	createMotobug(1450, 5);
	createMotobug(1650, 10);
	createMotobug(1920, 5);
	createMotobug(2100, 8);
	createMotobug(2280, 5);
	createMotobug(2450, 10);

	// Choppers under wooden bridge - jump up from water
	createChopper(220, -5);
	createChopper(280, -5);
	createChopper(340, -5);
	// Choppers in other water areas
	createChopper(1420, -10);
	createChopper(1460, -10);
	createChopper(1500, -10);

	// Buzz Bombers - more aerial threats
	createBuzzBomber(150, 28);
	createBuzzBomber(350, 30);
	createBuzzBomber(580, 32);
	createBuzzBomber(750, 25);
	createBuzzBomber(950, 30);
	createBuzzBomber(1100, 35);
	createBuzzBomber(1350, 28);
	createBuzzBomber(1550, 30);
	createBuzzBomber(1780, 32);
	createBuzzBomber(2000, 25);
	createBuzzBomber(2250, 28);
	createBuzzBomber(2480, 30);

	// Crabmeat - more projectile enemies
	createCrabmeat(180, 0);
	createCrabmeat(450, 5);
	createCrabmeat(550, 8);
	createCrabmeat(1000, 10);
	createCrabmeat(1350, -5);
	createCrabmeat(1700, 8);
	createCrabmeat(1900, 0);
	createCrabmeat(2180, 5);
	createCrabmeat(2400, 10);

	// Newtron - sneaky camouflaged enemies
	createNewtron(320, 8, 'green');
	createNewtron(620, 12, 'blue');
	createNewtron(880, 8, 'green');
	createNewtron(1280, 10, 'blue');
	createNewtron(1580, 12, 'green');
	createNewtron(1850, 8, 'blue');
	createNewtron(2150, 10, 'green');
	createNewtron(1480, 5, 'green');
	createNewtron(2250, 12, 'blue');

	// ===== RINGS =====
	// Opening area
	placeRingLine(20, 5, 150, 5, 8);
	placeRingLine(220, 8, 340, 8, 10);

	// After first bridge
	placeRingLine(380, 8, 480, 12, 8);

	// Platform section
	placeRingLine(550, 20, 750, 25, 12);

	// Log section
	placeRingLine(920, 15, 1100, 15, 10);
	placeRingArc(1150, 12, 8, 6, Math.PI * 0.6);

	// Waterfall section (secret area has bonus rings)
	placeRingLine(1320, 5, 1500, -5, 12);
	placeRingLine(1420, 25, 1480, 25, 5); // Behind waterfall bonus

	// Pre-loop area
	placeRingLine(1720, 12, 1850, 5, 10);

	// Between loops
	placeRingLine(1900, 5, 2050, 5, 12);

	// Final stretch
	placeRingLine(2220, 5, 2380, 10, 10);
	placeRingLine(2450, 12, 2600, 12, 10);

	// ===== ITEM MONITORS =====
	createItemMonitor(150, 5, 'rings');
	createItemMonitor(580, 25, 'shield');
	createItemMonitor(1000, 15, 'speed');
	createItemMonitor(1450, 30, 'invincibility'); // Behind waterfall
	createItemMonitor(1800, 10, 'rings');
	createItemMonitor(2400, 15, 'life'); // Before boss
}

// Terrain height helper for Act 2
function getTerrainHeightAtAct2(x) {
	if (x < 170) return 0;                              // Starting platform
	if (x < 375) return 2;                              // Wooden bridge area
	if (x < 500) return 0 + (x - 370) * 0.077;          // Rise after bridge (0 to 10)
	if (x < 650) return 10 - (x - 500) * 0.053;         // Descent (10 to 2)
	if (x < 900) return 0;                              // Flat section
	if (x < 1200) return 10;                            // Log section (elevated)
	if (x < 1300) return 10 - (x - 1200) * 0.1;         // Descent to waterfall
	if (x < 1500) return -8;                            // Waterfall dip
	if (x < 1700) return -8 + (x - 1500) * 0.09;        // Rise from waterfall
	if (x < 1900) return 10 - (x - 1700) * 0.05;        // Descent to loops
	if (x < 2200) return 0;                             // Loop section (flat)
	if (x < 2400) return (x - 2200) * 0.05;             // Rise to boss
	return 10;                                          // Boss approach
}

// =========================================================================
// EGGMAN BOSS FIGHT - COMPLETELY REWRITTEN
// =========================================================================

let bossSpawned = false;
let bossHealthBar = null;

function spawnEggmanBoss() {
	if (bossSpawned) return;
	bossSpawned = true;

	console.log('SPAWNING EGGMAN BOSS NOW');

	// Clean up any existing boss
	if (boss && boss.mesh) {
		scene.remove(boss.mesh);
	}
	const oldLabel = document.getElementById('bossLabel');
	if (oldLabel) oldLabel.remove();
	const oldHealthBar = document.getElementById('bossHealthBar');
	if (oldHealthBar) oldHealthBar.remove();

	// Create boss group
	const bossGroup = new THREE.Group();

	// EGGMOBILE - Large gray egg-shaped hovering vehicle
	const eggmobileGeom = new THREE.SphereGeometry(5, 16, 16);
	const eggmobileMat = new THREE.MeshBasicMaterial({ color: 0x666666 });
	const eggmobile = new THREE.Mesh(eggmobileGeom, eggmobileMat);
	eggmobile.scale.set(1.3, 1, 1);
	bossGroup.add(eggmobile);

	// Yellow cockpit window
	const cockpitGeom = new THREE.SphereGeometry(3, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2);
	const cockpitMat = new THREE.MeshBasicMaterial({ color: 0xFFFF00, side: THREE.DoubleSide });
	const cockpit = new THREE.Mesh(cockpitGeom, cockpitMat);
	cockpit.position.y = 2;
	cockpit.rotation.x = Math.PI;
	bossGroup.add(cockpit);

	// EGGMAN himself - sitting in cockpit
	// Body (red)
	const bodyGeom = new THREE.SphereGeometry(2, 12, 12);
	const bodyMat = new THREE.MeshBasicMaterial({ color: 0xFF0000 });
	const body = new THREE.Mesh(bodyGeom, bodyMat);
	body.position.y = 3;
	body.scale.set(1, 1.2, 0.8);
	bossGroup.add(body);

	// Head (skin color)
	const headGeom = new THREE.SphereGeometry(1.5, 12, 12);
	const headMat = new THREE.MeshBasicMaterial({ color: 0xFFCC99 });
	const head = new THREE.Mesh(headGeom, headMat);
	head.position.y = 5.5;
	bossGroup.add(head);

	// Big brown mustache
	const mustacheGeom = new THREE.BoxGeometry(4, 0.8, 1);
	const mustacheMat = new THREE.MeshBasicMaterial({ color: 0x8B4513 });
	const mustache = new THREE.Mesh(mustacheGeom, mustacheMat);
	mustache.position.set(0, 4.8, 1.5);
	bossGroup.add(mustache);

	// Glasses (black)
	const glassesGeom = new THREE.BoxGeometry(3.5, 1, 0.5);
	const glassesMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
	const glasses = new THREE.Mesh(glassesGeom, glassesMat);
	glasses.position.set(0, 5.8, 1.2);
	bossGroup.add(glasses);

	// Wrecking ball underneath
	const ballGeom = new THREE.SphereGeometry(3, 16, 16);
	const ballMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
	const ball = new THREE.Mesh(ballGeom, ballMat);
	ball.position.y = -10;
	bossGroup.add(ball);

	// Chain connecting ball to eggmobile
	for (let i = 0; i < 6; i++) {
		const linkGeom = new THREE.TorusGeometry(0.5, 0.2, 8, 16);
		const linkMat = new THREE.MeshBasicMaterial({ color: 0x444444 });
		const link = new THREE.Mesh(linkGeom, linkMat);
		link.position.y = -3 - i * 1.2;
		link.rotation.x = (i % 2) * Math.PI / 2;
		bossGroup.add(link);
	}

	// Position boss at player's location + offset to the right
	const spawnX = player.root.position.x + 50;
	const spawnY = player.root.position.y + 15;
	bossGroup.position.set(spawnX, spawnY, 0);

	scene.add(bossGroup);
	console.log('Boss mesh added to scene at:', spawnX, spawnY);

	// Store boss data
	boss = {
		mesh: bossGroup,
		ball: ball,
		x: spawnX,
		y: spawnY,
		health: 8,
		maxHealth: 8,
		state: 'MOVING',
		moveDir: -1,
		moveTimer: 0,
		attackTimer: 0,
		hurtTimer: 0,
		active: true
	};

	bossActive = true;

	// Show boss intro
	showPowerupText('DR. EGGMAN!', '#FF0000');

	// Create health bar UI
	createBossHealthBar();
}

function createBossHealthBar() {
	// Remove old ones first
	const oldLabel = document.getElementById('bossLabel');
	if (oldLabel) oldLabel.remove();
	const oldHealthBar = document.getElementById('bossHealthBar');
	if (oldHealthBar) oldHealthBar.remove();

	bossHealthBar = document.createElement("div");
	bossHealthBar.id = "bossHealthBar";
	bossHealthBar.style.cssText = `
		position: fixed;
		bottom: 30px;
		left: 50%;
		transform: translateX(-50%);
		width: 300px;
		height: 25px;
		background: #333;
		border: 3px solid #FFF;
		border-radius: 5px;
		overflow: hidden;
		z-index: 150;
	`;

	const healthFill = document.createElement("div");
	healthFill.id = "bossHealthFill";
	healthFill.style.cssText = `
		width: 100%;
		height: 100%;
		background: linear-gradient(to bottom, #FF0000, #CC0000);
		transition: width 0.3s;
	`;

	const bossLabel = document.createElement("div");
	bossLabel.id = "bossLabel";
	bossLabel.style.cssText = `
		position: fixed;
		bottom: 60px;
		left: 50%;
		transform: translateX(-50%);
		font-family: 'Arial Black', sans-serif;
		font-size: 20px;
		color: #FF0000;
		text-shadow: 2px 2px 0 #000;
		z-index: 150;
	`;
	bossLabel.textContent = "DR. EGGMAN";

	bossHealthBar.appendChild(healthFill);
	document.body.appendChild(bossLabel);
	document.body.appendChild(bossHealthBar);
}

function updateBossHealthBar() {
	if (!boss || !bossHealthBar) return;
	const fill = document.getElementById("bossHealthFill");
	if (fill) {
		fill.style.width = `${(boss.health / boss.maxHealth) * 100}%`;
	}
}

function updateBoss(dt) {
	if (!boss || !boss.active) return;

	// Keep boss at consistent height above player
	const targetY = player.root.position.y + 15;

	// Boss AI state machine
	switch (boss.state) {
		case 'MOVING':
			// Move back and forth, following player somewhat
			boss.moveTimer += dt;

			// Move towards player X but with oscillation
			const playerX = player.root.position.x;
			const bossX = boss.mesh.position.x;

			if (bossX > playerX + 40) {
				boss.moveDir = -1;
			} else if (bossX < playerX - 40) {
				boss.moveDir = 1;
			}

			boss.mesh.position.x += boss.moveDir * 20 * dt;
			boss.mesh.position.y = THREE.MathUtils.lerp(boss.mesh.position.y, targetY, dt * 2);

			// Attack periodically
			if (boss.moveTimer > 2.5) {
				boss.moveTimer = 0;
				boss.state = 'ATTACKING';
				boss.attackTimer = 0;
			}
			break;

		case 'ATTACKING':
			// Dive down toward player
			boss.attackTimer += dt;
			if (boss.attackTimer < 0.8) {
				// Diving down fast
				boss.mesh.position.y -= 40 * dt;
			} else if (boss.attackTimer < 1.8) {
				// Rising back up
				boss.mesh.position.y += 30 * dt;
			} else {
				boss.state = 'MOVING';
			}
			break;

		case 'HURT':
			// Flash and recoil
			boss.hurtTimer += dt;
			boss.mesh.visible = Math.floor(boss.hurtTimer * 15) % 2 === 0;
			boss.mesh.position.y += 8 * dt;

			if (boss.hurtTimer > 0.5) {
				boss.mesh.visible = true;
				boss.state = 'MOVING';
				boss.hurtTimer = 0;
			}
			break;

		case 'DEFEATED':
			// Explode and fly away
			boss.hurtTimer += dt;
			boss.mesh.position.y += 25 * dt;
			boss.mesh.position.x += 35 * dt;
			boss.mesh.rotation.z += 5 * dt;

			if (boss.hurtTimer > 3) {
				boss.active = false;
				boss.mesh.visible = false;
				bossActive = false;

				// Hide health bar
				const label = document.getElementById('bossLabel');
				const bar = document.getElementById('bossHealthBar');
				if (label) label.style.display = 'none';
				if (bar) bar.style.display = 'none';

				showPowerupText('ZONE CLEAR!', '#00FF00');
				setTimeout(() => {
					const msg = document.getElementById("msg");
					msg.textContent = "ACT 2 COMPLETE!";
					msg.style.color = "#00FF00";
					playWin();
					setTimeout(() => {
						transitionToAct3();
					}, 4000);
				}, 1000);
			}
			break;
	}

	// Check collision with player (only when not hurt/defeated)
	if (boss.state !== 'HURT' && boss.state !== 'DEFEATED') {
		const distToBoss = player.root.position.distanceTo(boss.mesh.position);
		const distToBall = player.root.position.distanceTo(boss.ball.getWorldPosition(new THREE.Vector3()));

		// Player hits boss from above (jumping on it)
		if (distToBoss < 8 && player.yVel < 0 && player.root.position.y > boss.mesh.position.y - 3) {
			// Hit the boss!
			boss.health--;
			boss.state = 'HURT';
			boss.hurtTimer = 0;
			player.yVel = 35; // Bounce off
			score += 100;
			scoreEl.textContent = score.toString().padStart(6, '0');
			playDestroy();
			spawnExplosion(boss.mesh.position.clone(), 0xFF4400);
			updateBossHealthBar();

			if (boss.health <= 0) {
				boss.state = 'DEFEATED';
				boss.hurtTimer = 0;
				score += 1000;
				scoreEl.textContent = score.toString().padStart(6, '0');
			}
		}
		// Player gets hit by wrecking ball or boss body
		else if ((distToBall < 5 || distToBoss < 6) && player.invulnFrames <= 0) {
			takeDamage();
		}
	}
}

// Check if player reached boss trigger point in Act 2
function checkBossTrigger() {
	if (currentAct === 2 && !bossSpawned && player.root.position.x > 2400) {
		spawnEggmanBoss();
	}
}

// ---- Input Handling ----
const keys = new Set();
window.addEventListener("keydown", (e) => {
	keys.add(e.key.toLowerCase());
	if (e.code === "Space") e.preventDefault();

	// Press G to skip to Act 2 instantly
	if (e.key.toLowerCase() === 'g' && currentAct === 1) {
		transitionToAct2();
		showPowerupText('SKIPPED TO ACT 2', '#FFAA00');
	}

	// Press H to skip to Act 3 instantly
	if (e.key.toLowerCase() === 'h') {
		transitionToAct3();
		showPowerupText('WARPED TO CHEMICAL PLANT', '#CC00FF');
	}

	// Press I for invincibility toggle (Debug/Playtest)
	if (e.key.toLowerCase() === 'i') {
		if (player.invulnFrames > 1000000) {
			player.invulnFrames = 0;
			showPowerupText('INVINCIBILITY OFF', '#FF4444');
		} else {
			player.invulnFrames = 100000000; // Effectively infinite
			showPowerupText('INVINCIBILITY ON', '#FFFFFF');
		}
	}
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

function down(...k) {
	return k.some((x) => keys.has(x));
}

// ---- Animation Helpers ----
function setAction(name, fade = 0.15) {
	const a = player.actions[name];
	if (!a || player.active === a) return;
	a.reset().setEffectiveWeight(1).play();
	if (player.active) player.active.crossFadeTo(a, fade, false);
	player.active = a;
}

function setActionSafe(name, fallbackSuffix) {
	if (player.actions[name]) return setAction(name);
	const found = Object.keys(player.actions).find((k) => k.toLowerCase().endsWith("|" + fallbackSuffix.toLowerCase()));
	if (found) setAction(found);
}

// ---- Physics Engine ----
const ray = new THREE.Raycaster();
const tmpOrigin = new THREE.Vector3();
const tmpDown = new THREE.Vector3(0, -1, 0);
const tmpRight = new THREE.Vector3(1, 0, 0);
const tmpLeft = new THREE.Vector3(-1, 0, 0);

function groundHitAt(x, y) {
	const meshes = getActiveCollisionMeshes();
	if (!meshes.length) return null;
	tmpOrigin.set(x, y, PHYS.lockZ);
	ray.set(tmpOrigin, tmpDown);
	ray.far = PHYS.groundProbe;
	const hits = ray.intersectObjects(meshes);
	return hits.length > 0 ? hits[0] : null;
}

// Wall collision check - horizontal raycast
function wallHitAt(x, y, direction) {
	const meshes = getActiveCollisionMeshes();
	if (!meshes.length) return null;
	tmpOrigin.set(x, y + 1.5, PHYS.lockZ); // Check at player center height
	const dir = direction > 0 ? tmpRight : tmpLeft;
	ray.set(tmpOrigin, dir);
	ray.far = 2.0; // Reduced check distance to prevent false positives
	const hits = ray.intersectObjects(meshes);
	if (hits.length > 0) {
		const hit = hits[0];
		// Check if this is actually a wall (steep surface) vs a slope we can walk on
		const normalY = Math.abs(hit.face.normal.y);
		if (normalY > PHYS.slopeThreshold) {
			// This is a slope, not a wall - allow walking on it
			return null;
		}
		return hit;
	}
	return null;
}

const loader = new GLTFLoader();
loader.load(SONIC_URL, (gltf) => {
	const model = gltf.scene;
	model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

	const box = new THREE.Box3().setFromObject(model);
	const size = new THREE.Vector3();
	box.getSize(size);
	const scale = 2.2 / Math.max(size.x, size.y, size.z);
	model.scale.setScalar(scale);

	const box2 = new THREE.Box3().setFromObject(model);
	model.position.y -= box2.min.y;
	model.rotation.y = Math.PI / 2;

	player.root.add(model);
	player.model = model;
	player.mixer = new THREE.AnimationMixer(model);
	gltf.animations.forEach((clip) => { player.actions[clip.name] = player.mixer.clipAction(clip); });
	setActionSafe(ANIM.idle, "idle");
}, undefined, (err) => console.error("Sonic load error:", err));

function snapPlayerToGround(force = false) {
	if (player.state === "LOOP") return;

	const hit = groundHitAt(player.root.position.x, player.root.position.y + 5.0);
	if (!hit) {
		player.onGround = false;
		if (player.state !== "HURT") player.state = "AIR";
		return;
	}

	const groundY = hit.point.y;
	const dy = player.root.position.y - groundY;

	if (force || (dy <= PHYS.groundSnap && player.yVel <= 0)) {
		const wasAir = !player.onGround;
		player.root.position.y = groundY;
		player.yVel = 0;
		player.onGround = true;
		player.groundNormal.copy(hit.face.normal).applyQuaternion(hit.object.quaternion);
		player.state = "GROUND";

		if (wasAir) {
			setActionSafe(ANIM.land, "stompland");
			setTimeout(() => {
				if (player.onGround) {
					if (Math.abs(player.xVel) > 0.5) setActionSafe(ANIM.run, "run");
					else setActionSafe(ANIM.idle, "idle");
				}
			}, 150);
		}
	} else {
		player.onGround = false;
		if (player.state !== "HURT") player.state = "AIR";
	}
}

function updateLoopPhysics(dt) {
	// Use the actual radius from the loop trigger
	const radius = player.currentLoopRadius || PHYS.loopRadius;
	const centerX = player.loopCenter.x;
	const centerY = player.loopCenter.y;

	// Calculate angular velocity based on horizontal speed
	const angularVel = player.xVel / radius;
	player.loopAngle += angularVel * dt;

	// CORRECT LOOP PATH:
	// Sonic enters from LEFT, goes UP the left side, OVER the top, DOWN the right side, exits RIGHT
	// At angle 0: bottom-left of loop (entry point)
	// At angle PI/2: top of loop
	// At angle PI: bottom-right (but we use 2*PI for full loop exit)
	//
	// Using parametric circle: start at angle PI (left side), go counter-clockwise
	// x = centerX + cos(PI - loopAngle) * radius = centerX - cos(loopAngle) * radius... WRONG
	//
	// FIXED: Start at left (angle = PI), rotate counter-clockwise (decreasing angle) to complete loop
	// Actually easier: start at 0, but offset the starting position
	// Entry at bottom-left means: angle measured from bottom, going counter-clockwise

	// Simple approach: angle 0 = bottom, increasing angle goes LEFT and UP (counter-clockwise)
	// Position: x = centerX + sin(angle) * radius  (sin(0)=0, sin(PI/2)=1 means goes LEFT at top)
	// NO - we want to go RIGHT. So we need clockwise from bottom-left entry.

	// CORRECT: Start from left side (x = centerX - radius), go UP (clockwise when viewed from front)
	// Use angle starting from -PI/2 (pointing left), increasing goes up then right then down
	const effectiveAngle = -Math.PI / 2 + player.loopAngle; // Start pointing left
	const targetX = centerX + Math.cos(effectiveAngle) * radius;
	const targetY = centerY + Math.sin(effectiveAngle) * radius;

	player.root.position.x = targetX;
	player.root.position.y = targetY;

	// DEPTH LAYERING: At top half of loop, player goes BEHIND the track
	// Top half = when effectiveAngle is between 0 and PI (upper semicircle)
	const isAtTop = effectiveAngle > 0 && effectiveAngle < Math.PI;
	if (isAtTop) {
		player.targetZ = -8; // Behind the track
	} else {
		player.targetZ = 8; // In front of the track
	}
	player.root.position.z = THREE.MathUtils.lerp(player.root.position.z, player.targetZ, dt * 15);

	// ANIMATION: Play run animation with body rotation following loop tangent
	if (player.model) {
		// Tangent direction is perpendicular to radius - rotate model to face tangent
		// Add PI/2 to effectiveAngle since model faces +X by default (after the Y rotation)
		player.model.rotation.z = effectiveAngle + Math.PI / 2;

		// Play run animation
		if (player.xVel > 15) {
			setActionSafe(ANIM.run, "run");
		} else {
			setActionSafe(ANIM.walk, "walk");
		}

		// Speed up animation based on velocity
		if (player.active && player.mixer) {
			player.active.timeScale = Math.max(0.8, Math.abs(player.xVel) / 20);
		}
	}

	// Apply gravity effect (slows when going up, speeds up going down)
	// Going up = effectiveAngle between -PI/2 and PI/2, sin is positive
	const gravityEffect = -Math.sin(effectiveAngle) * Math.abs(PHYS.gravity) * 0.12 * dt;
	player.xVel += gravityEffect;

	// Minimum speed check at top of loop - be more lenient to prevent falling off easily
	const atTop = effectiveAngle > Math.PI * 0.3 && effectiveAngle < Math.PI * 0.7;
	if (atTop && player.xVel < 3) {
		// Fall off the loop only if very slow
		player.state = "AIR";
		player.yVel = -8;
		player.xVel = Math.max(player.xVel * 0.5, 3);
		if (player.model) player.model.rotation.z = 0;
		player.root.position.z = PHYS.lockZ;
		player.currentLoop = null;
		return;
	}

	// Completed the loop (full 2*PI rotation)
	if (player.loopAngle >= Math.PI * 2) {
		player.state = "GROUND";
		player.loopAngle = 0;
		if (player.model) player.model.rotation.z = 0;
		// Exit to the right with momentum
		player.xVel = Math.max(player.xVel, PHYS.loopMinSpeed + 8);
		player.root.position.x = centerX + radius + 3;
		player.root.position.y = centerY - radius;
		player.root.position.z = PHYS.lockZ;
		player.currentLoop = null;
		snapPlayerToGround(true);
	}

	// Went backwards out of the loop
	if (player.loopAngle <= -0.2) {
		player.state = "GROUND";
		player.loopAngle = 0;
		if (player.model) player.model.rotation.z = 0;
		player.root.position.z = PHYS.lockZ;
		player.currentLoop = null;
		snapPlayerToGround(true);
	}
}

// Transport Tube Physics - player travels through tubes at high speed
function updateTubePhysics(dt) {
	const tube = player.currentTube;
	if (!tube) {
		player.state = "GROUND";
		return;
	}

	// Move through tube at high speed
	const tubeSpeed = Math.max(Math.abs(player.xVel), 35);
	const dir = player.xVel >= 0 ? 1 : -1;
	player.xVel = tubeSpeed * dir;

	// Move player along tube
	player.root.position.x += player.xVel * dt;

	// Keep player at tube Y level (with slight bob for visual effect)
	const tubeProgress = (player.root.position.x - tube.startX) / (tube.endX - tube.startX);
	const bobAmount = Math.sin(tubeProgress * Math.PI * 4) * 1.5;
	player.root.position.y = tube.y + bobAmount;

	// Keep Z at tube level
	player.root.position.z = tube.z || PHYS.lockZ;

	// Roll animation
	if (player.model) {
		player.model.rotation.z += dt * 15 * dir;
	}
	setActionSafe(ANIM.ball, "ball");

	// Exit tube when past end
	if ((dir > 0 && player.root.position.x > tube.endX) ||
		(dir < 0 && player.root.position.x < tube.startX)) {
		player.state = "AIR";
		player.currentTube = null;
		player.yVel = 8; // Small pop up when exiting
		if (player.model) player.model.rotation.z = 0;
		player.root.position.z = PHYS.lockZ;
	}
}

function spawnScatteredRings(count) {
	// Cap the number of physical rings to avoid performance hits, just like the originals
	const numToSpawn = Math.min(count, 32);
	const angleStep = (Math.PI * 1.2) / numToSpawn; // Spread in an upward arc

	for (let i = 0; i < numToSpawn; i++) {
		const ring = makeRing();
		ring.position.copy(player.root.position).add(new THREE.Vector3(0, 1.5, 0));
		scene.add(ring);

		// Alternate sides and vary speeds for a natural "explosion" look
		const side = i % 2 === 0 ? 1 : -1;
		const speed = 15 + Math.random() * 15;
		const angle = (Math.PI / 4) + (Math.floor(i / 2) * angleStep);

		scatteredRings.push({
			mesh: ring,
			xVel: Math.cos(angle) * speed * side,
			yVel: Math.sin(angle) * speed + 10,
			zVel: (Math.random() - 0.5) * 15, // Scatter into 3D space
			timer: 0,
			ttl: 4.0 // Time to live in seconds
		});
	}
}

function updateScatteredRings(dt) {
	for (let i = scatteredRings.length - 1; i >= 0; i--) {
		const sr = scatteredRings[i];
		sr.timer += dt;
		sr.ttl -= dt;

		// Apply Physics
		sr.yVel += PHYS.gravity * dt;
		sr.mesh.position.x += sr.xVel * dt;
		sr.mesh.position.y += sr.yVel * dt;
		sr.mesh.position.z += sr.zVel * dt;
		sr.mesh.rotation.y += dt * 10.0;

		// Floor Bounce
		const hit = groundHitAt(sr.mesh.position.x, sr.mesh.position.y + 0.5);
		if (hit && sr.yVel < 0 && sr.mesh.position.y < hit.point.y + 1.0) {
			sr.mesh.position.y = hit.point.y + 0.5;
			sr.yVel *= -0.6; // Bounciness
			sr.xVel *= 0.9;  // Friction
		}

		// Re-collection (after 0.5s delay) or Expiry
		const distToPlayer = sr.mesh.position.distanceTo(player.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)));
		if ((sr.timer > 0.5 && distToPlayer < 3.0) || sr.ttl <= 0) {
			if (sr.ttl > 0) {
				player.rings++;
				ringsEl.textContent = player.rings;
			}
			scene.remove(sr.mesh);
			scatteredRings.splice(i, 1);
			continue;
		}

		// Flicker before disappearing
		if (sr.ttl < 1.5) {
			sr.mesh.visible = Math.floor(Date.now() / 100) % 2 === 0;
		}
	}
}

// ---- Procedural Audio Setup (8-bit Style Sounds) ----
const AudioContextClass = window.AudioContext || window.webkitAudioContext;
const audioCtx = AudioContextClass ? new AudioContextClass() : null;

// Resume audio context on first interaction to satisfy browser policies
window.addEventListener("keydown", () => {
	if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}, { once: true });

function playTone(freqStart, freqEnd, duration, type = 'square', volume = 0.3) {
	if (!audioCtx) return;
	const oscillator = audioCtx.createOscillator();
	const gainNode = audioCtx.createGain();

	oscillator.type = type;
	oscillator.frequency.setValueAtTime(freqStart, audioCtx.currentTime);
	oscillator.frequency.linearRampToValueAtTime(freqEnd, audioCtx.currentTime + duration);

	gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
	gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration);

	oscillator.connect(gainNode);
	gainNode.connect(audioCtx.destination);

	oscillator.start();
	oscillator.stop(audioCtx.currentTime + duration);
}

function playJump() { playTone(300, 600, 0.15, 'square', 0.4); }
function playRing() { playTone(800, 1000, 0.1, 'triangle', 0.3); }
function playLoseRings() { playTone(500, 200, 0.3, 'sawtooth', 0.4); }
function playDestroy() { playTone(200, 100, 0.2, 'square', 0.3); }
function playSpring() { playTone(400, 800, 0.2, 'sine', 0.4); }
function playSpikes() { playTone(300, 150, 0.25, 'sawtooth', 0.3); }
function playWin() {
	playTone(600, 900, 0.1, 'triangle', 0.4);
	setTimeout(() => playTone(900, 1200, 0.1, 'triangle', 0.4), 150);
	setTimeout(() => playTone(1200, 1500, 0.15, 'triangle', 0.4), 300);
}

function updateEntities(dt, time) {
	for (let i = entities.length - 1; i >= 0; i--) {
		const e = entities[i];
		const distSq = e.mesh.position.distanceToSquared(player.root.position);

		// Transport Tube Entry - enter when rolling OR moving fast enough
		if (e.type === 'TRANSPORT_TUBE' && player.state !== "TUBE") {
			const dx = Math.abs(player.root.position.x - e.mesh.position.x);
			const dy = Math.abs(player.root.position.y - e.y);
			const fastEnough = Math.abs(player.xVel) > 15;
			if (dx < e.length / 2 && dy < 8 && (player.rolling || fastEnough)) {
				player.state = "TUBE";
				player.currentTube = e;
				player.rolling = true; // Auto-roll in tube
				playSpring();
			}
		}

		if (e.type === 'ENEMY' && e.alive) {
			// Default patrol behavior for ground enemies
			if (e.enemyType === 'MOTOBUG' || e.enemyType === 'CRABMEAT') {
				e.mesh.position.x += e.dir * e.speed * dt;
				if (Math.abs(e.mesh.position.x - e.startX) > e.range) e.dir *= -1;
				e.mesh.rotation.y = e.dir > 0 ? 0 : Math.PI;

				// Snap to ground surface so enemy stays on top of grass
				const groundHit = groundHitAt(e.mesh.position.x, e.mesh.position.y + 10);
				if (groundHit) {
					e.mesh.position.y = groundHit.point.y + 2; // +2 for enemy body height
				}
			}

			// Buzz Bomber - flying sine wave pattern
			if (e.enemyType === 'BUZZER') {
				e.mesh.position.x += e.dir * e.speed * dt;
				if (Math.abs(e.mesh.position.x - e.startX) > e.range) e.dir *= -1;
				e.mesh.rotation.y = e.dir > 0 ? 0 : Math.PI;
				e.mesh.position.y = e.startY + Math.sin(time * 2) * 5;
			}

			// Chopper - jumps from below bridges/water
			if (e.enemyType === 'CHOPPER') {
				e.jumpTimer += dt;
				if (e.jumpTimer >= e.jumpCooldown) {
					// Jump up
					const jumpProgress = (e.jumpTimer - e.jumpCooldown) / 1.5; // 1.5 second jump cycle
					if (jumpProgress < 1) {
						// Going up and down in a parabola
						const t = jumpProgress * 2 - 1; // -1 to 1
						const height = e.jumpHeight * (1 - t * t); // Parabolic arc
						e.mesh.position.y = e.baseY + height;
						// Face upward when rising, downward when falling
						e.mesh.rotation.z = t < 0 ? -0.5 : 0.5;
					} else {
						// Reset jump
						e.jumpTimer = 0;
						e.mesh.position.y = e.baseY;
						e.mesh.rotation.z = 0;
					}
				}
			}

			// Newtron - appears when player gets close
			if (e.enemyType === 'NEWTRON') {
				const distToPlayer = Math.sqrt(distSq);
				if (!e.revealed && distToPlayer < e.detectionRange) {
					e.revealed = true;
					e.mesh.visible = true;
					e.revealTimer = 0;
				}
				if (e.revealed) {
					e.revealTimer += dt;
					// Flash effect when appearing
					if (e.revealTimer < 0.5) {
						e.mesh.visible = Math.floor(e.revealTimer * 10) % 2 === 0;
					} else {
						e.mesh.visible = true;
					}
				}
				// Snap to ground surface
				const groundHit = groundHitAt(e.mesh.position.x, e.mesh.position.y + 10);
				if (groundHit) {
					e.mesh.position.y = groundHit.point.y + 1.5;
				}
			}

			// Crabmeat - walks and raises claws occasionally
			if (e.enemyType === 'CRABMEAT') {
				e.attackCooldown -= dt;
				// Animate claw raising when player is near
				if (distSq < 400 && e.attackCooldown <= 0) {
					e.attackCooldown = 3.0;
					// Visual feedback - claws raise (handled by animation)
				}
			}

			// Collision detection with player - only if enemy is visible and above ground
			// Newtrons start invisible so don't collide until revealed
			// Choppers only collide when jumping above water (y > 0)
			const isVisible = e.mesh.visible && (e.enemyType !== 'NEWTRON' || e.revealed);
			const isChopperAboveWater = e.enemyType !== 'CHOPPER' || e.mesh.position.y > 0;
			if (distSq < 9 && isVisible && isChopperAboveWater) {
				if (player.yVel < 0 || player.rolling || player.state === "LOOP") {
					e.alive = false;
					e.mesh.visible = false;
					player.yVel = 25;
					score += 100;
					scoreEl.textContent = score.toString().padStart(6, '0');
					spawnExplosion(e.mesh.position, 0xffaa00);
					playDestroy();
				} else if (player.invulnFrames <= 0) {
					takeDamage();
				}
			}
		}

		// Rotating log hazard collision
		if (e.type === 'ROTATING_LOG') {
			// Rotate the log visually
			e.mesh.rotation.x += e.rotationSpeed * dt;

			// Check collision with player
			const dx = Math.abs(player.root.position.x - e.x);
			const dy = Math.abs(player.root.position.y - e.y);
			if (dx < 8 && dy < 5 && player.invulnFrames <= 0) {
				takeDamage();
			}
		}

		if (e.type === 'SPRING' && distSq < 6 && player.yVel <= 0) {
			player.yVel = e.power;
			player.state = "AIR";
			player.onGround = false;
			setActionSafe(ANIM.ball, "ball");
			playSpring();
		}

		// Spikes - snap to ground and check collision
		if (e.type === 'HAZARD') {
			// Snap spikes to ground surface
			const groundHit = groundHitAt(e.mesh.position.x, e.mesh.position.y + 10);
			if (groundHit) {
				e.mesh.position.y = groundHit.point.y + 2; // Spikes sit on top of grass
			}

			// Collision - player can jump over them
			if (player.invulnFrames <= 0) {
				const spikeWidth = 5;
				const spikeHeight = 4;
				const dx = Math.abs(player.root.position.x - e.mesh.position.x);
				const dy = player.root.position.y - e.mesh.position.y;
				// Hit if within horizontal range and at spike height (can jump over)
				if (dx < spikeWidth && dy > -1 && dy < spikeHeight) {
					takeDamage();
					playSpikes();
				}
			}
		}

		if (e.type === 'PLATFORM') {
			e.mesh.position.x = e.startX + Math.sin(time) * e.range;
			if (distSq < 16 && player.yVel <= 0 && player.root.position.y > e.mesh.position.y) {
				player.root.position.y = e.mesh.position.y + 1;
				player.yVel = 0;
				player.onGround = true;
			}
		}

		// Item Monitors - break from below or by rolling/jumping into
		if (e.type === 'MONITOR' && e.alive && distSq < 9) {
			// Can break by: jumping from below, rolling into, or bouncing on top
			const hitFromBelow = player.yVel > 0 && player.root.position.y < e.mesh.position.y;
			const hitByRolling = player.rolling;
			const hitFromTop = player.yVel < 0 && player.root.position.y > e.mesh.position.y;

			if (hitFromBelow || hitByRolling || hitFromTop) {
				e.alive = false;
				e.mesh.visible = false;
				spawnExplosion(e.mesh.position, 0xffff00);
				playDestroy();

				// Apply power-up effect with notification
				switch (e.monitorType) {
					case 'rings':
						player.rings += 10;
						ringsEl.textContent = player.rings;
						score += 100;
						showPowerupText('10 RINGS!', '#FFD700');
						break;
					case 'shield':
						player.hasShield = true;
						showPowerupText('SHIELD - Protects from 1 hit!', '#00AAFF');
						break;
					case 'invincibility':
						player.invulnFrames = 1200; // ~20 seconds at 60fps
						showPowerupText('INVINCIBILITY - 20 seconds!', '#FFFFFF');
						break;
					case 'speed':
						PHYS.maxSpeed = 70;
						setTimeout(() => { PHYS.maxSpeed = 50; }, 20000);
						showPowerupText('SPEED SHOES - Go fast!', '#FF4400');
						break;
					case 'life':
						score += 1000;
						playWin();
						showPowerupText('EXTRA LIFE!', '#00FF00');
						break;
				}
				scoreEl.textContent = score.toString().padStart(6, '0');
			}
		}
	}

	// Rings
	ringGroup.children.forEach((r) => {
		if (!r.visible) return;
		r.rotation.y += dt * 5.0;
		const d2 = r.position.distanceToSquared(player.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)));
		if (d2 < 2.5) {
			r.visible = false;
			player.rings++;
			ringsEl.textContent = player.rings;
			playRing();
		}
	});

	// Update HUD Time
	const elapsed = Math.floor((Date.now() - startTime) / 1000);
	const mins = Math.floor(elapsed / 60);
	const secs = elapsed % 60;
	timeEl.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
}

function takeDamage() {
	// Shield absorbs one hit
	if (player.hasShield) {
		player.hasShield = false;
		player.invulnFrames = 60;
		playLoseRings(); // Play a sound
		return;
	}

	if (player.rings > 0) {
		spawnScatteredRings(player.rings);
		player.rings = 0;
		ringsEl.textContent = "0";
		player.invulnFrames = 120;
		player.yVel = 15;
		player.xVel = -player.xVel * 0.5;
		player.state = "HURT";
		playLoseRings();
	} else {
		// Death - respawn at start
		player.root.position.set(0, 5, PHYS.lockZ);
		player.xVel = 0;
		player.yVel = 0;
		player.state = "GROUND";
		startTime = Date.now();
	}
}

let parallaxTime = 0;
function updateCamera(dt) {
	const target = new THREE.Vector3(player.root.position.x, player.root.position.y + 3, PHYS.lockZ);
	const lookAhead = THREE.MathUtils.clamp(player.xVel * 0.8, -15, 15);
	const camPos = new THREE.Vector3(player.root.position.x + lookAhead, player.root.position.y + 12, 45);
	camera.position.lerp(camPos, 4 * dt);
	camera.lookAt(target);

	// Update time for animated parallax effects
	parallaxTime += dt;

	// Update Parallax layers
	parallaxLayers.forEach((layer) => {
		// Base parallax movement - follow camera with parallax factor
		layer.mesh.position.x = camera.position.x * layer.factor;
	});

	// Animate 3D clouds - gentle floating motion
	clouds3D.forEach((cloud, i) => {
		// Slow horizontal drift
		cloud.mesh.position.x = cloud.baseX + camera.position.x * (0.3 + Math.abs(cloud.z) / 1000) + parallaxTime * 2;
		// Gentle vertical bob
		cloud.mesh.position.y = cloud.baseY + Math.sin(parallaxTime * 0.3 + i * 0.5) * 2;
	});
}

let won = false;
let finishXCurrent = finishX; // Track current level's finish line

function checkWin() {
	if (won) return;

	// Act 1 completion - transition to Act 2
	if (currentAct === 1 && player.root.position.x >= finishXCurrent) {
		won = true;
		const msg = document.getElementById("msg");
		msg.textContent = "ACT 1 CLEAR!";
		msg.style.color = "#00ff00";
		player.xVel = 0;
		playWin();

		// Transition to Act 2 after delay
		setTimeout(() => {
			msg.textContent = "";
			transitionToAct2();
		}, 3000);
	}

	// Act 3 completion
	if (currentAct === 3 && player.root.position.x >= finishXCurrent) {
		won = true;
		const msg = document.getElementById("msg");
		msg.textContent = "GAME COMPLETE!";
		msg.style.color = "#FFD700";
		player.xVel = 0;
		playWin();
	}

	// Act 2 - boss must be defeated (handled in updateBoss)
}
function clearCurrentLevel() {
	// Remove level meshes from scene
	collisionLayers.foreground.forEach(m => scene.remove(m));
	collisionLayers.background.forEach(m => scene.remove(m));
	// Clear the arrays
	collisionLayers.foreground.length = 0;
	collisionLayers.background.length = 0;

	// Remove rings
	while(ringGroup.children.length > 0) {
		ringGroup.remove(ringGroup.children[0]);
	}

	// Remove entities (enemies, springs, monitors, etc.)
	entities.forEach(e => scene.remove(e.mesh));
	entities.length = 0;

	// Remove parallax layers
	parallaxLayers.forEach(l => scene.remove(l.mesh));
	parallaxLayers.length = 0;

	// Remove 3D clouds
	clouds3D.forEach(c => scene.remove(c.mesh));
	clouds3D.length = 0;

	// Remove loops
	loopMeshes.forEach(m => scene.remove(m));
	loopMeshes.length = 0;
	loopObjects.forEach(l => scene.remove(l.group));
	loopObjects.length = 0;

	// Remove layer triggers
	layerSwitchTriggers.forEach(t => scene.remove(t));
	layerSwitchTriggers.length = 0;

	// Remove scattered rings
	scatteredRings.forEach(sr => scene.remove(sr.mesh));
	scatteredRings.length = 0;

	// Reset boss state
	bossSpawned = false;
	bossActive = false;
	if (boss && boss.mesh) {
		scene.remove(boss.mesh);
		boss = null;
	}
	const oldLabel = document.getElementById('bossLabel');
	const oldBar = document.getElementById('bossHealthBar');
	if (oldLabel) oldLabel.remove();
	if (oldBar) oldBar.remove();
}

function createChemicalPlantLevel() {
	// CPZ Aesthetic: Dark industrial blue sky with purple/magenta chemical glow
	scene.background = new THREE.Color(0x000022);
	scene.fog.color.set(0x000033);
	scene.fog.near = 80;
	scene.fog.far = 800;

	// Update textures for CPZ look (Blue/Yellow industrial checkers)
	const canvas = document.createElement("canvas");
	canvas.width = 128; canvas.height = 128;
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#0055AA"; ctx.fillRect(0,0,128,128);
	ctx.fillStyle = "#003366";
	ctx.fillRect(0,0,64,64); ctx.fillRect(64,64,64,64);
	Textures.checkered.image = canvas;
	Textures.checkered.needsUpdate = true;

	const canvasG = document.createElement("canvas");
	canvasG.width = 64; canvasG.height = 64;
	const ctxG = canvasG.getContext("2d");
	ctxG.fillStyle = "#FFCC00"; ctxG.fillRect(0,0,64,64);
	ctxG.fillStyle = "#000000";
	ctxG.fillRect(0, 28, 64, 8);
	Textures.grass.image = canvasG;
	Textures.grass.needsUpdate = true;

	// ========== ONE CONTINUOUS GROUND - NO WALLS ==========
	// The entire level is ONE terrain mesh to prevent any blocking walls
	const fullLevel = [
		// Start flat
		{x: -50, y: 0},
		{x: 400, y: 0},
		// Gentle dip for first tube area
		{x: 500, y: -5},
		{x: 700, y: -5},
		// Rise back up
		{x: 900, y: 0},
		{x: 1200, y: 0},
		// Second tube area - slight dip
		{x: 1400, y: -3},
		{x: 1600, y: -3},
		// Rise to loop area
		{x: 1800, y: 0},
		{x: 2000, y: 0},
		// Loop section flat
		{x: 2300, y: 0},
		// Continue to end
		{x: 2600, y: 0},
		{x: 3000, y: 0},
		{x: 3200, y: 0}
	];
	createTerrainMesh(fullLevel, 40, 20);

	// ========== RINGS EVERYWHERE ==========
	// Section 1: Start (0-400)
	placeRingLine(50, 5, 200, 5, 8);
	placeRingLine(250, 5, 380, 5, 6);

	// Section 2: First tube area (400-700)
	placeRingLine(420, 0, 480, 0, 4);
	placeRingLine(550, 0, 680, 0, 6);

	// Section 3: Middle run (700-1200)
	placeRingLine(720, 5, 880, 5, 8);
	placeRingLine(950, 5, 1150, 5, 10);

	// Section 4: Second tube area (1200-1600)
	placeRingLine(1220, 2, 1300, 2, 4);
	placeRingLine(1500, 2, 1580, 2, 4);

	// Section 5: Pre-loop (1600-2000)
	placeRingLine(1620, 5, 1780, 5, 8);
	placeRingLine(1850, 5, 1980, 5, 6);

	// Section 6: Loop area (2000-2300)
	placeRingLine(2020, 5, 2080, 5, 4);
	placeRingLine(2200, 5, 2280, 5, 4);

	// Section 7: Final stretch (2300-3200)
	placeRingLine(2350, 5, 2550, 5, 10);
	placeRingLine(2650, 5, 2950, 5, 15);
	placeRingLine(3000, 5, 3150, 5, 8);

	// ========== TRANSPORT TUBES ==========
	// Purple tube near start
	createTransportTube(550, 0, 120, 0xCC00FF);

	// Cyan speed tube in middle
	createTransportTube(1400, 2, 200, 0x00FFFF);

	// Gold tube near end
	createTransportTube(2800, 5, 200, 0xFFCC00);

	// ========== LOOP ==========
	createLoop(2100, 0, 25);

	// ========== ENEMIES ==========
	// Motobugs patrolling ground
	createMotobug(300, 5);
	createMotobug(800, 5);
	createMotobug(1100, 5);
	createMotobug(1700, 5);
	createMotobug(2400, 5);
	createMotobug(2900, 5);

	// BuzzBombers flying above
	createBuzzBomber(450, 25);
	createBuzzBomber(900, 30);
	createBuzzBomber(1350, 25);
	createBuzzBomber(1900, 30);
	createBuzzBomber(2500, 25);
	createBuzzBomber(3050, 30);

	// Crabmeats at key points
	createCrabmeat(650, 0);
	createCrabmeat(1250, 2);
	createCrabmeat(2250, 5);

	// ========== SPRINGS FOR FUN ==========
	// Yellow springs for small boosts
	createSpring(750, 5, 'yellow');
	createSpring(1550, 2, 'yellow');
	createSpring(2350, 5, 'yellow');

	// ========== DECORATIVE BACKGROUND ==========
	const bgPipeMat = new THREE.MeshStandardMaterial({
		color: 0x666688,
		metalness: 0.8,
		roughness: 0.3
	});
	for (let i = 0; i < 25; i++) {
		const bgPipe = new THREE.Mesh(
			new THREE.CylinderGeometry(3, 3, 80 + Math.random() * 40, 8),
			bgPipeMat
		);
		bgPipe.position.set(i * 140, -25 + Math.random() * 15, -40 - Math.random() * 20);
		bgPipe.rotation.z = Math.PI / 2;
		scene.add(bgPipe);
	}

	// Glowing neon lights
	const neonMat = new THREE.MeshStandardMaterial({
		color: 0xFF00FF,
		emissive: 0xFF00FF,
		emissiveIntensity: 0.8
	});
	for (let i = 0; i < 35; i++) {
		const neonLight = new THREE.Mesh(
			new THREE.BoxGeometry(0.5, 0.5, 8),
			neonMat
		);
		neonLight.position.set(i * 95, -20 + Math.sin(i) * 8, -30);
		scene.add(neonLight);
	}

	// ========== GOAL POST ==========
	const poleMat = new THREE.MeshStandardMaterial({
		color: 0x00FFFF,
		emissive: 0x00AAAA,
		emissiveIntensity: 0.5
	});
	const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 25), poleMat);
	pole.position.set(3150, 12, 0);
	scene.add(pole);

	finishXCurrent = 3150;
}

// Helper function to create transport tubes at ground level
function createTransportTube(x, y, length, color) {
	const pipeMat = new THREE.MeshStandardMaterial({
		color: color,
		emissive: color,
		emissiveIntensity: 0.3,
		metalness: 0.8,
		transparent: true,
		opacity: 0.85
	});

	const pipe = new THREE.Mesh(
		new THREE.CylinderGeometry(5, 5, length, 16),
		pipeMat
	);
	pipe.position.set(x, y, PHYS.lockZ);
	pipe.rotation.z = Math.PI / 2;
	scene.add(pipe);

	// Add tube entrance/exit rings for visual clarity
	const ringMat = new THREE.MeshStandardMaterial({
		color: 0xFFFFFF,
		emissive: color,
		emissiveIntensity: 0.5
	});
	const entranceRing = new THREE.Mesh(
		new THREE.TorusGeometry(5.5, 0.5, 8, 16),
		ringMat
	);
	entranceRing.position.set(x - length/2, y, PHYS.lockZ);
	entranceRing.rotation.y = Math.PI / 2;
	scene.add(entranceRing);

	const exitRing = new THREE.Mesh(
		new THREE.TorusGeometry(5.5, 0.5, 8, 16),
		ringMat
	);
	exitRing.position.set(x + length/2, y, PHYS.lockZ);
	exitRing.rotation.y = Math.PI / 2;
	scene.add(exitRing);

	entities.push({
		type: 'TRANSPORT_TUBE',
		mesh: pipe,
		length: length,
		startX: x - length / 2,
		endX: x + length / 2,
		y: y,
		z: PHYS.lockZ
	});
}

function transitionToAct3() {
	clearCurrentLevel();
	
	// Reset player
	player.root.position.set(0, 10, PHYS.lockZ);
	player.xVel = 0;
	player.yVel = 0;
	player.state = "GROUND";
	player.onGround = true;
	player.currentLayer = 0;
	player.targetZ = PHYS.lockZ;

	currentAct = 3;
	won = false;
	bossSpawned = false;
	bossActive = false;
	boss = null;

	createChemicalPlantLevel();
	showPowerupText('CHEMICAL PLANT - ACT 1', '#CC00FF');
}

function transitionToAct2() {
	// Reset player position
	player.root.position.set(0, 5, PHYS.lockZ);
	clearCurrentLevel();
	
	player.xVel = 0;
	player.yVel = 0;
	player.state = "GROUND";

	// Update act
	currentAct = 2;
	won = false;

	// Update finish line for Act 2 (boss arena)
	finishXCurrent = 3100;

	// Reset boss spawn flag for new Act 2
	bossSpawned = false;
	bossActive = false;
	boss = null;

	// Create Act 2 level
	createGHZAct2();

	// Boss will spawn when player reaches x > 2400 (handled by checkBossTrigger)

	// Show act notification
	showPowerupText('GREEN HILL ZONE - ACT 2', '#FFDD00');
}

function updateAnimState() {
	if (!player.model || !player.mixer) return;
	const moving = Math.abs(player.xVel) > 0.5;

	if (player.spindashCharge > 0) return setActionSafe(ANIM.squat, "squat");
	// Loop animation is handled in updateLoopPhysics - don't override it here
	if (player.state === "LOOP") return;
	if (player.state === "TUBE") return setActionSafe(ANIM.ball, "ball");
	if (player.rolling) return setActionSafe(ANIM.ball, "ball");
	if (player.state === "AIR") return setActionSafe(ANIM.fall, "fall");
	if (player.state === "HURT") return setActionSafe(ANIM.fall, "fall");

	if (moving) {
		if (Math.abs(player.xVel) > 30) setActionSafe(ANIM.dash, "dash");
		else if (Math.abs(player.xVel) > 15) setActionSafe(ANIM.run, "run");
		else setActionSafe(ANIM.walk, "walk");
	} else {
		setActionSafe(ANIM.idle, "idle");
	}
}

const clock = new THREE.Clock();

function updatePlayer(dt) {
	if (won) {
		snapPlayerToGround();
		updateAnimState();
		return;
	}

	if (player.invulnFrames > 0) player.invulnFrames--;

	const left = down("a", "arrowleft") ? -1 : 0;
	const right = down("d", "arrowright") ? 1 : 0;
	const jump = down(" ");
	const rollKey = down("s", "arrowdown");

	// Water Check
	player.isUnderwater = player.root.position.y < PHYS.waterLevel;
	const gravity = player.isUnderwater ? PHYS.waterGravity : PHYS.gravity;
	const friction = player.isUnderwater ? PHYS.waterFriction : PHYS.friction;

	// Layer Switch Triggers - check if player passes through a layer switch zone
	for (const trigger of layerSwitchTriggers) {
		const dx = player.root.position.x - trigger.position.x;
		const dy = player.root.position.y - trigger.position.y;
		if (Math.abs(dx) < 5 && Math.abs(dy) < 10) {
			const newLayer = trigger.userData.targetLayer;
			if (player.currentLayer !== newLayer) {
				player.currentLayer = newLayer;
				player.targetZ = trigger.userData.targetZ;
			}
		}
	}

	// Smoothly interpolate Z position for layer transitions (when not in loop)
	if (player.state !== "LOOP") {
		player.root.position.z = THREE.MathUtils.lerp(player.root.position.z, player.targetZ, dt * 8);
	}

	// Loop Entry - check if player is near a loop trigger and moving fast enough
	// Lower speed requirement for easier loop entry
	if ((player.state === "GROUND" || player.state === "AIR") && player.xVel > 8) {
		for (const loopData of loopObjects) {
			const trigger = loopData.trigger;
			const dx = player.root.position.x - trigger.position.x;
			const dy = player.root.position.y - trigger.position.y;
			// Enter if close to the trigger zone - larger hitbox for easier entry
			if (Math.abs(dx) < 12 && Math.abs(dy) < 15) {
				player.state = "LOOP";
				player.loopCenter.set(trigger.userData.centerX, trigger.userData.centerY);
				player.currentLoopRadius = trigger.userData.radius;
				player.currentLoop = loopData; // Store reference for depth layering
				player.loopAngle = 0;
				player.yVel = 0;
				// Boost speed to ensure successful loop completion
				player.xVel = Math.max(player.xVel, 28);
				break;
			}
		}
	}

	if (player.state === "LOOP") {
		updateLoopPhysics(dt);
	} else if (player.state === "TUBE") {
		updateTubePhysics(dt);
	} else {
		const inputDir = left + right;

		// Spindash - charge when holding down while nearly stationary
		if (rollKey && player.onGround && Math.abs(player.xVel) < 2.0 && !player.rolling) {
			player.spindashCharge = Math.min(player.spindashCharge + dt * 4.0, 3.0);
			player.xVel = 0;
		} else if (!rollKey && player.spindashCharge > 0) {
			// Release spindash
			player.rolling = true;
			const dir = player.model ? (player.model.rotation.y > 0 ? 1 : -1) : 1;
			player.xVel = dir * (35 + player.spindashCharge * 20);
			player.spindashCharge = 0;
		}

		// Rolling - start rolling when pressing down while moving fast
		if (rollKey && player.onGround && Math.abs(player.xVel) > 8.0 && !player.rolling) {
			player.rolling = true;
			player.xVel *= 1.05; // Small speed boost when starting roll
		}

		// Stop rolling when too slow OR when player releases down key and presses opposite direction
		if (player.rolling) {
			if (Math.abs(player.xVel) < PHYS.rollMinSpeed) {
				player.rolling = false;
			}
			// Allow breaking out of roll by pressing opposite direction
			if (!rollKey && inputDir !== 0 && Math.sign(inputDir) !== Math.sign(player.xVel)) {
				player.rolling = false;
				player.xVel *= 0.7; // Slow down when breaking out
			}
		}

		// Horizontal Movement
		if (player.onGround) {
			const slopeForce = -player.groundNormal.x * Math.abs(gravity) * (player.rolling ? 1.5 : 0.6);
			player.xVel += slopeForce * dt;
		}
		if (!player.rolling && player.spindashCharge === 0) {
			const accel = player.onGround ? PHYS.accel : PHYS.accel * 0.6;
			if (inputDir !== 0) {
				player.xVel += inputDir * accel * dt;
				if (player.onGround && Math.abs(player.xVel) > 20 && Math.random() > 0.7) particles.push(new Particle(player.root.position, new THREE.Vector3(-player.xVel*0.2, 2, 0), 0xcccccc, 0.3));
			} else {
				player.xVel *= Math.pow(player.onGround ? friction : PHYS.airDrag, dt * 60);
			}
			player.xVel = THREE.MathUtils.clamp(player.xVel, -PHYS.maxSpeed, PHYS.maxSpeed);
		} else if (player.rolling) {
			// Rolling GAINS speed over time (like classic Sonic)
			const rollDir = Math.sign(player.xVel) || 1;
			player.xVel += rollDir * PHYS.rollAccel * dt;
			// Clamp rolling speed to boost speed
			player.xVel = THREE.MathUtils.clamp(player.xVel, -PHYS.boostSpeed, PHYS.boostSpeed);
		}

		// Facing
		if (player.model && player.spindashCharge === 0 && Math.abs(player.xVel) > 0.5) {
			player.model.rotation.y = player.xVel > 0 ? Math.PI / 2 : -Math.PI / 2;
		}

		// Jump
		if (jump && player.onGround && player.spindashCharge === 0) {
			player.onGround = false;
			player.state = "AIR";
			player.yVel = PHYS.jumpVel;
			playJump();
			if (!player.rolling) setActionSafe(ANIM.ball, "ball");
		}

		player.yVel += gravity * dt;

		// Wall collision check BEFORE moving - gentler handling
		if (player.xVel !== 0) {
			const wallHit = wallHitAt(player.root.position.x, player.root.position.y, player.xVel);
			if (wallHit && wallHit.distance < 1.5) {
				// Hit a wall - slow down and slide along it instead of hard stop
				const speedReduction = Math.max(0.3, 1 - (1.5 - wallHit.distance) / 1.5);
				player.xVel *= speedReduction;
				// Only stop completely if very close and moving fast
				if (wallHit.distance < 0.8 && Math.abs(player.xVel) > 5) {
					player.xVel = 0;
					player.rolling = false;
				}
				// Gentle pushback
				const pushDir = wallHit.face.normal.x > 0 ? 1 : -1;
				player.root.position.x += pushDir * PHYS.wallPushback;
			}
		}

		player.root.position.x += player.xVel * dt;
		player.root.position.y += player.yVel * dt;
		// ---- SIMPLE Pit Respawn Fix (No Crashes) ----
// 1. Find this exact line in your updatePlayer(dt) function:
// player.root.position.y += player.yVel * dt;

// 2. PASTE the following BLOCK IMMEDIATELY AFTER that line (before player.root.position.z = PHYS.lockZ;):

if (player.root.position.y < -100) {
  if (player.rings > 0) {
    spawnScatteredRings(player.rings);
    player.rings = 0;
    ringsEl.textContent = "0";
  } else {
    startTime = Date.now(); // Restart time only if died with 0 rings
  }
  player.root.position.set(0, 5, PHYS.lockZ);
  player.xVel = 0;
  player.yVel = 0;
  player.state = "GROUND";
  player.onGround = true;
  player.rolling = false;
  player.spindashCharge = 0;
  player.invulnFrames = 60; // Brief invincibility after respawn
}

// That's it! Respawns at start, scatters rings if you had any. Adjust -100 if needed.
		player.root.position.z = PHYS.lockZ;

		snapPlayerToGround();
	}

	updateAnimState();
	updateEntities(dt, clock.elapsedTime);
	updateScatteredRings(dt);
	
	// Update Particles
	for (let i = particles.length - 1; i >= 0; i--) {
		if (!particles[i].update(dt)) particles.splice(i, 1);
	}

	// Check if we should spawn boss in Act 2
	checkBossTrigger();

	// Update boss if active
	if (bossActive && boss) {
		updateBoss(dt);
	}

	checkWin();
}

function animate() {
	requestAnimationFrame(animate);
	const dt = Math.min(0.033, clock.getDelta());
	if (player.mixer) player.mixer.update(dt);
	updatePlayer(dt);
	updateCamera(dt);
	renderer.render(scene, camera);
}
animate();

window.addEventListener("resize", () => {
	camera.aspect = window.innerWidth / window.innerHeight;
	camera.updateProjectionMatrix();
	renderer.setSize(window.innerWidth, window.innerHeight);
});
// ---- BASIC Sonic 1991 Intro Screen Patch ----
// Paste at bottom - creates overlay title screen, pauses game until SPACE pressed

let introActive = true;

// Create intro overlay
const introCanvas = document.createElement('canvas');
introCanvas.width = window.innerWidth;
introCanvas.height = window.innerHeight;
introCanvas.style.cssText = `
  position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
  z-index: 1000; pointer-events: none; background: #000;
`;
document.body.appendChild(introCanvas);

const introCtx = introCanvas.getContext('2d');

// Resize handler for intro canvas
function resizeIntro() {
  introCanvas.width = window.innerWidth;
  introCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeIntro);
resizeIntro();

// Intro animation loop
function introLoop() {
  if (!introActive) return;
  requestAnimationFrame(introLoop);

  const ctx = introCtx;
  const w = introCanvas.width;
  const h = introCanvas.height;
  const time = Date.now() * 0.005;

  // Gradient background like OG Sega blue
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#001122');
  grad.addColorStop(0.5, '#004488');
  grad.addColorStop(1, '#000044');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stars / particles for space feel
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 50; i++) {
    const x = (i * 123.456 + time * 20) % w;
    const y = (i * 789.012 + time * 10) % h;
    ctx.fillRect(x, y, 2, 2);
  }

  // Title: SONIC THE HEDGEHOG
  ctx.save();
  ctx.translate(w / 2, h / 2 - 50);
  ctx.rotate(Math.sin(time * 2) * 0.05); // Gentle spin
  ctx.scale(1.5 + Math.sin(time * 3) * 0.05, 1.5 + Math.sin(time * 3) * 0.05);

  // SONIC (big bold)
  ctx.font = 'bold 120px Arial Black';
  ctx.fillStyle = '#00ffff';
  ctx.shadowColor = '#00ffff';
  ctx.shadowBlur = 20;
  ctx.textAlign = 'center';
  ctx.fillText('SONIC', 0, 0);

  // THE HEDGEHOG (below)
  ctx.font = 'bold 48px Arial';
  ctx.fillStyle = '#ffff00';
  ctx.shadowColor = '#ffff00';
  ctx.shadowBlur = 10;
  ctx.fillText('THE HEDGEHOG', 0, 60);

  ctx.restore();

  // PRESS SPACE TO START (blinking)
  const blink = Math.sin(time * 5) > 0 ? 1 : 0.3;
  ctx.save();
  ctx.translate(w / 2, h / 2 + 150);
  ctx.font = 'bold 36px Arial';
  ctx.fillStyle = `rgba(255, 255, 255, ${blink})`;
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = 10;
  ctx.textAlign = 'center';
  ctx.fillText('PRESS SPACE TO START', 0, 0);
  ctx.restore();
}
introLoop();

// Override keydown to start game
const originalKeydown = window.onkeydown; // But use addEventListener
window.addEventListener('keydown', (e) => {
  if (introActive && (e.code === 'Space' || e.key === 'Enter')) {
    introActive = false;
    introCanvas.remove();
    e.preventDefault();
    return;
  }
  // Original keys
  keys.add(e.key.toLowerCase());
  if (e.code === "Space") e.preventDefault();
}, true); // Capture phase to block before game

// Pause game updates until started
// Find in animate(): Wrap updates with if(!introActive)
const originalAnimate = animate;
animate = function() {
  requestAnimationFrame(animate);
  if (introActive) {
    renderer.render(scene, camera); // Static bg
    return;
  }
  const dt = Math.min(0.033, clock.getDelta());
  if (player.mixer) player.mixer.update(dt);
  updatePlayer(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
};
