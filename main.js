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
scene.add(dirLight.target);

// 2. Cannon-es 物理世界
const world = new CANNON.World();
world.gravity.set(0, -9.82, 0);
world.broadphase = new CANNON.NaiveBroadphase();
world.defaultContactMaterial.friction = 0.4; // 恢復基礎摩擦力，讓箱子能在地上煞停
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

// 3. 生成障礙物 (箱子)
const dynamicObjects = [];
const boxGeo = new THREE.BoxGeometry(3, 3, 3);
const boxMat = new THREE.MeshStandardMaterial({ color: 0xff8800 });

for (let i = 0; i < 10; i++) {
    const boxMesh = new THREE.Mesh(boxGeo, boxMat);
    const startX = (i % 2 === 0 ? -4 : 4);
    const startZ = 10 + i * 6;
    boxMesh.position.set(startX, 1.5, startZ); 
    boxMesh.castShadow = true;
    boxMesh.receiveShadow = true;
    scene.add(boxMesh);

    const boxBody = new CANNON.Body({
        mass: 120,             // 增加重量，撞擊更有份量
        linearDamping: 0.4,    // 增加線性阻尼，滑行一段距離就會停下
        angularDamping: 0.4,   // 增加旋轉阻尼，避免無限翻滾
        shape: new CANNON.Box(new CANNON.Vec3(1.5, 1.5, 1.5))
    });
    boxBody.position.copy(boxMesh.position);
    world.addBody(boxBody);
    
    dynamicObjects.push({ 
        mesh: boxMesh, 
        body: boxBody, 
        startPos: new CANNON.Vec3(startX, 1.5, startZ) 
    });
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

// 5. 第三人稱自由視角系統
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

// 6. 主迴圈
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.1);
    world.step(1 / 60, dt, 3); 
    player.update(input);

    dirLight.position.set(
        player.mesh.position.x + 20,
        player.mesh.position.y + 40,
        player.mesh.position.z + 20
    );
    dirLight.target.position.copy(player.mesh.position);

    for (let i = 0; i < dynamicObjects.length; i++) {
        const obj = dynamicObjects[i];
        
        // 若箱子掉出邊界，自動重置回原位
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

    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
