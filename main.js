import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Player } from './player.js';
import { City } from './city.js';

// 1. Three.js 場景
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);
scene.fog = new THREE.Fog(0x87CEEB, 80, 260);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const mapRadius = 60;

const minimapCamera = new THREE.OrthographicCamera(
    -mapRadius,
    mapRadius,
    mapRadius,
    -mapRadius,
    1,
    300
);

minimapCamera.up.set(0, 0, -1);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// 光照
scene.add(new THREE.AmbientLight(0xffffff, 0.65));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
dirLight.position.set(30, 60, 30);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 1024;
dirLight.shadow.mapSize.height = 1024;
dirLight.shadow.camera.near = 0.5;
dirLight.shadow.camera.far = 160;
dirLight.shadow.camera.left = -70;
dirLight.shadow.camera.right = 70;
dirLight.shadow.camera.top = 70;
dirLight.shadow.camera.bottom = -70;
scene.add(dirLight);
scene.add(dirLight.target);

// 2. Cannon-es 物理世界與獨立材質
const world = new CANNON.World();
world.gravity.set(0, -9.82, 0);
world.broadphase = new CANNON.SAPBroadphase(world);

const groundMat = new CANNON.Material('ground');
const playerMat = new CANNON.Material('player');
const boxMatPhys = new CANNON.Material('box');

// 車子與地面：摩擦力 0（保證車子順暢起步不卡死）
world.addContactMaterial(new CANNON.ContactMaterial(groundMat, playerMat, {
    friction: 0,
    restitution: 0.1
}));

// 箱子與地面：摩擦力 0.35（撞飛後自然翻滾煞停，不會滑出地圖）
world.addContactMaterial(new CANNON.ContactMaterial(groundMat, boxMatPhys, {
    friction: 0.35,
    restitution: 0.2
}));

// 車子與箱子：低彈性（低速可推動，高速撞飛但不會像彈珠彈上天）
world.addContactMaterial(new CANNON.ContactMaterial(playerMat, boxMatPhys, {
    friction: 0.2,
    restitution: 0.1
}));

// 物理無限大地面
const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), material: groundMat });
groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
world.addBody(groundBody);

// 3. 生成城市街區與建築
const city = new City(scene, world);

// 4. 生成動態障礙物 (箱子)
const dynamicObjects = [];
const boxGeo = new THREE.BoxGeometry(2.5, 2.5, 2.5);
const boxMat = new THREE.MeshStandardMaterial({ color: 0xff8800 });

for (let i = 0; i < 6; i++) {
    const boxMesh = new THREE.Mesh(boxGeo, boxMat);
    const startX = (i % 2 === 0 ? -3 : 3);
    const startZ = 15 + i * 8;
    boxMesh.position.set(startX, 1.25, startZ); 
    boxMesh.castShadow = true;
    boxMesh.receiveShadow = true;
    scene.add(boxMesh);

    const boxBody = new CANNON.Body({
        mass: 60,
        material: boxMatPhys,
        linearDamping: 0.25,
        angularDamping: 0.3,
        shape: new CANNON.Box(new CANNON.Vec3(1.25, 1.25, 1.25))
    });
    boxBody.position.copy(boxMesh.position);
    world.addBody(boxBody);
    
    dynamicObjects.push({ 
        mesh: boxMesh, 
        body: boxBody, 
        startPos: new CANNON.Vec3(startX, 1.25, startZ) 
    });
}

// 5. 玩家與輸入系統
const player = new Player(scene, world, playerMat);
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

// 6. 第三人稱自由視角系統
let cameraYawOffset = 0;
let cameraPitch = 0.3;
const cameraDistance = 15;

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
    cameraPitch = Math.max(-0.5, Math.min(1.2, cameraPitch)); 
    
    prevMouseX = e.clientX;
    prevMouseY = e.clientY;
});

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

// 7. 主迴圈
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.1);
    world.step(1 / 60, dt, 3); 
    player.update(input);

    dirLight.position.set(
        player.mesh.position.x + 30,
        player.mesh.position.y + 60,
        player.mesh.position.z + 30
    );
    dirLight.target.position.copy(player.mesh.position);

    for (let i = 0; i < dynamicObjects.length; i++) {
        const obj = dynamicObjects[i];
        
        if (obj.body.position.y < -10) {
            obj.body.position.copy(obj.startPos);
            obj.body.velocity.set(0, 0, 0);
            obj.body.angularVelocity.set(0, 0, 0);
            obj.body.quaternion.set(0, 0, 0, 1);
        }

        obj.mesh.position.copy(obj.body.position);
        obj.mesh.quaternion.copy(obj.body.quaternion);
    }

    const playerYaw = Math.atan2(player.forwardVec.x, player.forwardVec.z);
    const totalYaw = playerYaw + cameraYawOffset;

    const offsetX = -cameraDistance * Math.cos(cameraPitch) * Math.sin(totalYaw);
    const offsetY = cameraDistance * Math.sin(cameraPitch);
    const offsetZ = -cameraDistance * Math.cos(cameraPitch) * Math.cos(totalYaw);

    const targetCameraPos = new THREE.Vector3(
        player.mesh.position.x + offsetX,
        Math.max(0.8, player.mesh.position.y + offsetY),
        player.mesh.position.z + offsetZ
    );

    camera.position.lerp(targetCameraPos, 0.15); 
    camera.lookAt(player.mesh.position.x, player.mesh.position.y + 1.5, player.mesh.position.z);

    // 更新時速表
const kmh = Math.round(Math.abs(player.currentSpeed) * 4.5);
speedEl.innerHTML = `${kmh}<span>KM/H</span>`;

// 更新小地圖中央箭頭方向
minimapArrow.style.transform =
    `translate(-50%, -50%) rotate(${-playerYaw + Math.PI}rad)`;

// 1. 先渲染主畫面
renderer.setViewport(
    0,
    0,
    window.innerWidth,
    window.innerHeight
);
renderer.setScissor(
    0,
    0,
    window.innerWidth,
    window.innerHeight
);
renderer.setScissorTest(false);
renderer.render(scene, camera);

// 2. 再渲染右上角小地圖
const mapSize = 140;
const mapX = window.innerWidth - mapSize - 18;
const mapY = window.innerHeight - mapSize - 18;

minimapCamera.position.set(
    player.mesh.position.x,
    120,
    player.mesh.position.z
);

minimapCamera.lookAt(
    player.mesh.position.x,
    0,
    player.mesh.position.z
);

renderer.setViewport(mapX, mapY, mapSize, mapSize);
renderer.setScissor(mapX, mapY, mapSize, mapSize);
renderer.setScissorTest(true);
renderer.render(scene, minimapCamera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();

const speedEl = document.getElementById('speedometer');
const minimapArrow = document.getElementById('minimap-arrow');
