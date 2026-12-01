import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Player } from './player.js';

// 1. Three.js 場景
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);
scene.fog = new THREE.Fog(0x87CEEB, 50, 200);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// 光照
scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
dirLight.position.set(20, 40, 20);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 1024;
dirLight.shadow.mapSize.height = 1024;
dirLight.shadow.camera.near = 0.5;
dirLight.shadow.camera.far = 100;
dirLight.shadow.camera.left = -50;
dirLight.shadow.camera.right = 50;
dirLight.shadow.camera.top = 50;
dirLight.shadow.camera.bottom = -50;
scene.add(dirLight);
scene.add(dirLight.target); // 新增這行：讓平行光目標點可以動態更新

// 2. Cannon-es 物理世界
const world = new CANNON.World();
world.gravity.set(0, -9.82, 0);
world.broadphase = new CANNON.NaiveBroadphase();

world.defaultContactMaterial.friction = 0;
world.defaultContactMaterial.restitution = 0.1;

const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
world.addBody(groundBody);

const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: 0x445544 })
);
groundMesh.rotation.x = -Math.PI / 2;
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// 3. 生成障碍物 (箱子)
// 【終極修正】：在玩家正前方 (Z+) 排成一條龍，左右交錯，絕對看得到！
const dynamicObjects = [];
const boxGeo = new THREE.BoxGeometry(3, 3, 3);
const boxMat = new THREE.MeshStandardMaterial({ color: 0xff8800 }); // 改成亮橘色更顯眼

for (let i = 0; i < 10; i++) {
    const boxMesh = new THREE.Mesh(boxGeo, boxMat);
    // Z 從 10 開始，每隔 6 單位放一個。X 在 -4 和 4 之間交錯
    boxMesh.position.set((i % 2 === 0 ? -4 : 4), 1.5, 10 + i * 6); 
    boxMesh.castShadow = true;
    boxMesh.receiveShadow = true;
    scene.add(boxMesh);

    const boxBody = new CANNON.Body({
        mass: 50,
        shape: new CANNON.Box(new CANNON.Vec3(1.5, 1.5, 1.5))
    });
    boxBody.position.copy(boxMesh.position);
    world.addBody(boxBody);
    
    dynamicObjects.push({ mesh: boxMesh, body: boxBody });
}

// 4. 玩家與輸入系統
const player = new Player(scene, world);
const input = { x: 0, y: 0, boost: false };

// PC 鍵盤
window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyW') input.y = 1;
    if (e.code === 'KeyS') input.y = -1;
    if (e.code === 'KeyA') input.x = -1;
    if (e.code === 'KeyD') input.x = 1;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.boost = true;
});
window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyW' || e.code === 'KeyS') input.y = 0;
    if (e.code === 'KeyA' || e.code === 'KeyD') input.x = 0;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.boost = false;
});

// 手機搖桿
const joystickZone = document.createElement('div');
joystickZone.style.cssText = 'position: absolute; bottom: 20px; left: 20px; width: 150px; height: 150px; z-index: 10;';
document.body.appendChild(joystickZone);

const joystick = nipplejs.create({
    zone: joystickZone, mode: 'static', position: { left: '50%', top: '50%' },
    color: 'white', size: 120, restOpacity: 0.5, fadeTime: 0
});
joystick.on('move', (evt, data) => { input.x = data.vector.x; input.y = data.vector.y; });
joystick.on('end', () => { input.x = 0; input.y = 0; });

// 手機 N2O
const boostBtn = document.getElementById('boost-btn');
const setBoost = (state) => { input.boost = state; boostBtn.classList.toggle('active', state); };
boostBtn.addEventListener('touchstart', (e) => { e.preventDefault(); setBoost(true); });
boostBtn.addEventListener('touchend', (e) => { e.preventDefault(); setBoost(false); });
boostBtn.addEventListener('touchcancel', (e) => { e.preventDefault(); setBoost(false); });
boostBtn.addEventListener('mousedown', () => setBoost(true));
boostBtn.addEventListener('mouseup', () => setBoost(false));
boostBtn.addEventListener('mouseleave', () => setBoost(false));

// ==========================================
// 5. 核心新增：第三人稱自由視角系統
// ==========================================
let cameraYawOffset = 0; // 玩家手動滑動產生的水平偏移
let cameraPitch = 0.3;   // 垂直俯仰角 (微微俯視)
const cameraDistance = 15; // 相機距離

// --- PC 滑鼠控制 ---
let isDragging = false;
let prevMouseX = 0, prevMouseY = 0;

renderer.domElement.addEventListener('mousedown', (e) => {
    isDragging = true;
    prevMouseX = e.clientX;
    prevMouseY = e.clientY;
});
window.addEventListener('mouseup', () => isDragging = false);
window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const deltaX = e.clientX - prevMouseX;
    const deltaY = e.clientY - prevMouseY;
    
    cameraYawOffset -= deltaX * 0.005;
    cameraPitch += deltaY * 0.005;
    // 限制俯仰角，避免翻轉
    cameraPitch = Math.max(-0.5, Math.min(1.2, cameraPitch)); 
    
    prevMouseX = e.clientX;
    prevMouseY = e.clientY;
});

// --- 手機觸控控制 (右半邊螢幕) ---
let touchStartX = 0, touchStartY = 0;
let isTouchDragging = false;

renderer.domElement.addEventListener('touchstart', (e) => {
    for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].clientX > window.innerWidth / 2) {
            isTouchDragging = true;
            touchStartX = e.touches[i].clientX;
            touchStartY = e.touches[i].clientY;
            break;
        }
    }
});
renderer.domElement.addEventListener('touchmove', (e) => {
    if (!isTouchDragging) return;
    for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].clientX > window.innerWidth / 2) {
            const deltaX = e.touches[i].clientX - touchStartX;
            const deltaY = e.touches[i].clientY - touchStartY;
            
            cameraYawOffset -= deltaX * 0.005;
            cameraPitch += deltaY * 0.005;
            cameraPitch = Math.max(-0.5, Math.min(1.2, cameraPitch));
            
            touchStartX = e.touches[i].clientX;
            touchStartY = e.touches[i].clientY;
            break;
        }
    }
});
renderer.domElement.addEventListener('touchend', () => isTouchDragging = false);

// ==========================================
// 6. 主迴圈
// ==========================================
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);

    // 1. 取得真實幀間隔時間（限制最大 0.1 秒，避免切換分頁回來物理炸開）
    const dt = Math.min(clock.getDelta(), 0.1);
    world.step(1 / 60, dt, 3); 
    
    player.update(input);

    // 2. 讓方向光與陰影範圍永遠跟著玩家移動
    dirLight.position.set(
        player.mesh.position.x + 20,
        player.mesh.position.y + 40,
        player.mesh.position.z + 20
    );
    dirLight.target.position.copy(player.mesh.position);

    // 3. 同步動態障礙物
    for (let i = 0; i < dynamicObjects.length; i++) {
        const obj = dynamicObjects[i];
        obj.mesh.position.copy(obj.body.position);
        obj.mesh.quaternion.copy(obj.body.quaternion);
    }

    // 4. 修正相機位置（從 player.forwardVec 算精準角度，並置於車尾後方）
    const playerYaw = Math.atan2(player.forwardVec.x, player.forwardVec.z);
    const totalYaw = playerYaw + cameraYawOffset;

    // 加上負號，確保相機在車尾後方 (-Z) 而非車頭前方 (+Z)
    const offsetX = -cameraDistance * Math.cos(cameraPitch) * Math.sin(totalYaw);
    const offsetY = cameraDistance * Math.sin(cameraPitch);
    const offsetZ = -cameraDistance * Math.cos(cameraPitch) * Math.cos(totalYaw);

    const targetCameraPos = new THREE.Vector3(
        player.mesh.position.x + offsetX,
        Math.max(0.8, player.mesh.position.y + offsetY), // 防止相機往下轉時穿進地板底下
        player.mesh.position.z + offsetZ
    );

    camera.position.lerp(targetCameraPos, 0.15); 
    camera.lookAt(player.mesh.position.x, player.mesh.position.y + 1.5, player.mesh.position.z);

    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
