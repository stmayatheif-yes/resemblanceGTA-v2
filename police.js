import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class PoliceManager {
    constructor(scene, world, cityStep, gridRadius, trafficMaterial) {
        this.scene = scene;
        this.world = world;
        this.step = cityStep;
        this.gridRadius = gridRadius;
        this.material = trafficMaterial;

        this.wantedLevel = 0;      // 0 ~ 5 星
        this.evadeTimer = 0;       // 甩開警車的冷卻計時器
        this.crimeCooldown = 0;    // 避免單次擦撞連續狂升星的冷卻
        this.policeCars = [];
        this.flashTimer = 0;

        this._createHUD();
    }

    _createHUD() {
        // 通緝星級顯示（放在右上角小地圖左側）
        this.starsEl = document.createElement('div');
        this.starsEl.style.cssText = `
            position: absolute; top: 20px; right: 170px;
            font-family: Arial, sans-serif; font-size: 26px; letter-spacing: 3px;
            color: rgba(255, 255, 255, 0.25);
            text-shadow: 0 2px 6px rgba(0,0,0,0.8);
            z-index: 25; pointer-events: none;
        `;
        this.starsEl.textContent = '★★★★★';
        document.body.appendChild(this.starsEl);
    }

    // 外部呼叫：發生碰撞或犯罪時增加通緝星級
    addWantedLevel(amount = 1) {
        if (this.crimeCooldown > 0) return;
        this.wantedLevel = Math.min(5, this.wantedLevel + amount);
        this.evadeTimer = 0;
        this.crimeCooldown = 2.0; // 2 秒內不重複計算同一次碰撞
    }

    _createPoliceCarMesh() {
        const group = new THREE.Group();

        // 黑白雙色警車車身
        const bodyGeo = new THREE.BoxGeometry(1.95, 0.78, 4.3);
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.35, metalness: 0.4 });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = 0.56;
        bodyMesh.castShadow = true;
        group.add(bodyMesh);

        // 白色車門中段塗裝
        const doorGeo = new THREE.BoxGeometry(1.98, 0.76, 1.8);
        const doorMat = new THREE.MeshStandardMaterial({ color: 0xf5f6fa, roughness: 0.4 });
        const doorMesh = new THREE.Mesh(doorGeo, doorMat);
        doorMesh.position.y = 0.56;
        group.add(doorMesh);

        // 車頂
        const roofGeo = new THREE.BoxGeometry(1.55, 0.62, 2.0);
        const roofMat = new THREE.MeshStandardMaterial({ color: 0xecf0f1, roughness: 0.3 });
        const roofMesh = new THREE.Mesh(roofGeo, roofMat);
        roofMesh.position.set(0, 1.1, -0.2);
        group.add(roofMesh);

        // 車頂紅藍爆閃警示燈條
        const lightGeo = new THREE.BoxGeometry(0.55, 0.16, 0.25);
        const redLightMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
        const blueLightMat = new THREE.MeshBasicMaterial({ color: 0x0044ff });

        const redLight = new THREE.Mesh(lightGeo, redLightMat);
        redLight.position.set(-0.32, 1.48, -0.2);
        group.add(redLight);

        const blueLight = new THREE.Mesh(lightGeo, blueLightMat);
        blueLight.position.set(0.32, 1.48, -0.2);
        group.add(blueLight);

        // 四顆輪胎
        const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12);
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
        [[-1.02, 0.38, 1.25], [1.02, 0.38, 1.25], [-1.02, 0.38, -1.25], [1.02, 0.38, -1.25]].forEach(pos => {
            const w = new THREE.Mesh(wheelGeo, wheelMat);
            w.rotation.z = Math.PI / 2;
            w.position.set(...pos);
            group.add(w);
        });

        this.scene.add(group);
        return { group, redLightMat, blueLightMat };
    }

    // 在距離玩家 1~2 個街區外的路口生成警車
    _spawnPoliceCar(playerPos) {
        const { group, redLightMat, blueLightMat } = this._createPoliceCarMesh();

        const angle = Math.random() * Math.PI * 2;
        const spawnDist = this.step * 1.4; // 約 70m 外出現
        const rawX = playerPos.x + Math.cos(angle) * spawnDist;
        const rawZ = playerPos.z + Math.sin(angle) * spawnDist;

        // 對齊最近的馬路座標
        const roadX = Math.round(rawX / this.step) * this.step;
        const roadZ = Math.round(rawZ / this.step) * this.step;

        const shape = new CANNON.Box(new CANNON.Vec3(0.98, 0.56, 2.15));
        const body = new CANNON.Body({
            mass: 165, // 警車比一般車重，撞擊更有壓迫感
            shape: shape,
            material: this.material,
            position: new CANNON.Vec3(roadX, 1.3, roadZ),
            linearDamping: 0.2,
            angularDamping: 0.4,
            allowSleep: false
        });
        body.angularFactor.set(0, 1, 0);
        this.world.addBody(body);

        // 小地圖上的紅藍警車雷達點
        const minimapBorder = document.getElementById('minimap-border');
        const blipEl = document.createElement('div');
        blipEl.style.cssText = `
            position: absolute; width: 8px; height: 8px; border-radius: 50%;
            background: #ff2222; border: 1px solid white;
            transform: translate(-50%, -50%);
        `;
        if (minimapBorder) minimapBorder.appendChild(blipEl);

        this.policeCars.push({ mesh: group, body, redLightMat, blueLightMat, blipEl });
    }

    _clearAllPolice() {
        this.policeCars.forEach(cop => {
            this.scene.remove(cop.mesh);
            this.world.removeBody(cop.body);
            if (cop.blipEl) cop.blipEl.remove();
        });
        this.policeCars = [];
    }

    update(dt, playerPos, mapRadius) {
        if (this.crimeCooldown > 0) this.crimeCooldown -= dt;
        this.flashTimer += dt;

        // 目標警車數量隨星級增加（1星1台，最高4台圍捕）
        const desiredCops = this.wantedLevel > 0 ? Math.min(4, this.wantedLevel) : 0;

        while (this.policeCars.length < desiredCops) {
            this._spawnPoliceCar(playerPos);
        }
        if (this.wantedLevel === 0 && this.policeCars.length > 0) {
            this._clearAllPolice();
        }

        // 紅藍警示燈交替爆閃頻率
        const flashPhase = Math.floor(this.flashTimer * 8) % 2 === 0;

        let anyCopClose = false;

        for (let i = 0; i < this.policeCars.length; i++) {
            const cop = this.policeCars[i];
            cop.body.wakeUp();

            // 警燈紅藍爆閃
            cop.redLightMat.color.setHex(flashPhase ? 0xff1111 : 0x440000);
            cop.blueLightMat.color.setHex(flashPhase ? 0x001144 : 0x1166ff);

            const pos = cop.body.position;
            const dx = playerPos.x - pos.x;
            const dz = playerPos.z - pos.z;
            const dist = Math.hypot(dx, dz);

            if (dist < 65) anyCopClose = true;

            // 若警車被甩太遠（超過 150m），直接傳送到玩家前方/側方路口重新包夾
            if (dist > 150) {
                const reAngle = Math.random() * Math.PI * 2;
                const nx = Math.round((playerPos.x + Math.cos(reAngle) * 75) / this.step) * this.step;
                const nz = Math.round((playerPos.z + Math.sin(reAngle) * 75) / this.step) * this.step;
                cop.body.position.set(nx, 1.3, nz);
                cop.body.velocity.set(0, 0, 0);
            }

            // 追逐速度隨星級提升（1星 22m/s ~ 5星 34m/s）
            const chaseSpeed = 20 + this.wantedLevel * 2.8;
            const dirX = dx / (dist || 1);
            const dirZ = dz / (dist || 1);

            const vy = cop.body.velocity.y;
            cop.body.velocity.set(dirX * chaseSpeed, vy, dirZ * chaseSpeed);

            // 車頭朝向玩家平滑轉向
            const targetYaw = Math.atan2(dirX, dirZ);
            const targetQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), targetYaw);
            cop.mesh.quaternion.slerp(targetQuat, 0.15);
            cop.body.quaternion.set(cop.mesh.quaternion.x, cop.mesh.quaternion.y, cop.mesh.quaternion.z, cop.mesh.quaternion.w);

            cop.mesh.position.set(pos.x, pos.y - 0.56, pos.z);

            // 更新小地圖上的警車雷達點
            if (cop.blipEl) {
                const inRange = dist <= mapRadius;
                cop.blipEl.style.display = inRange ? 'block' : 'none';
                if (inRange) {
                    cop.blipEl.style.left = `${50 + (dx / mapRadius) * 50}%`;
                    cop.blipEl.style.top = `${50 + (dz / mapRadius) * 50}%`;
                    cop.blipEl.style.background = flashPhase ? '#ff2222' : '#2288ff';
                }
            }
        }

        // 逃脫冷卻：所有警車都在 65m 外時開始倒數降星
        if (this.wantedLevel > 0) {
            if (!anyCopClose) {
                this.evadeTimer += dt;
                if (this.evadeTimer >= 8.0) {
                    this.wantedLevel = Math.max(0, this.wantedLevel - 1);
                    this.evadeTimer = 0;
                }
            } else {
                this.evadeTimer = 0;
            }
        }

        // 更新通緝星級 HUD（有警星時紅藍交替閃爍）
        if (this.starsEl) {
            const filled = '★'.repeat(this.wantedLevel);
            const empty = '☆'.repeat(5 - this.wantedLevel);
            if (this.wantedLevel > 0) {
                const activeColor = anyCopClose
                    ? (flashPhase ? '#ff3333' : '#3399ff')
                    : '#ffffff';
                this.starsEl.innerHTML = `<span style="color:${activeColor}">${filled}</span><span style="color:rgba(255,255,255,0.3)">${empty}</span>`;
            } else {
                this.starsEl.innerHTML = `<span style="color:rgba(255,255,255,0.25)">${empty}</span>`;
            }
        }
    }
}
