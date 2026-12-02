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
        this.evadeTimer = 0;       // 甩開警車的倒數計時器
        this.evadeDuration = 4.0;  // 脫離視線 4 秒直接消星
        this.crimeCooldown = 0;
        this.policeCars = [];
        this.flashTimer = 0;

        this._createHUD();
    }

    _createHUD() {
        this.starsEl = document.createElement('div');
        this.starsEl.style.cssText = `
            position: absolute; top: 20px; right: 170px;
            font-family: Arial, sans-serif; font-size: 26px; letter-spacing: 3px;
            color: rgba(255, 255, 255, 0.25);
            text-shadow: 0 2px 6px rgba(0,0,0,0.8);
            z-index: 25; pointer-events: none; text-align: right;
        `;
        this.starsEl.textContent = '★★★★★';
        document.body.appendChild(this.starsEl);
    }

    addWantedLevel(amount = 1) {
        if (this.crimeCooldown > 0) return;
        this.wantedLevel = Math.min(5, this.wantedLevel + amount);
        this.evadeTimer = 0;
        this.crimeCooldown = 2.5; // 2.5 秒內不重複計算同一次擦撞
    }

    _createPoliceCarMesh() {
        const group = new THREE.Group();

        const bodyGeo = new THREE.BoxGeometry(1.95, 0.78, 4.3);
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.35, metalness: 0.4 });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = 0.56;
        bodyMesh.castShadow = true;
        group.add(bodyMesh);

        const doorGeo = new THREE.BoxGeometry(1.98, 0.76, 1.8);
        const doorMat = new THREE.MeshStandardMaterial({ color: 0xf5f6fa, roughness: 0.4 });
        const doorMesh = new THREE.Mesh(doorGeo, doorMat);
        doorMesh.position.y = 0.56;
        group.add(doorMesh);

        const roofGeo = new THREE.BoxGeometry(1.55, 0.62, 2.0);
        const roofMat = new THREE.MeshStandardMaterial({ color: 0xecf0f1, roughness: 0.3 });
        const roofMesh = new THREE.Mesh(roofGeo, roofMat);
        roofMesh.position.set(0, 1.1, -0.2);
        group.add(roofMesh);

        const lightGeo = new THREE.BoxGeometry(0.55, 0.16, 0.25);
        const redLightMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
        const blueLightMat = new THREE.MeshBasicMaterial({ color: 0x0044ff });

        const redLight = new THREE.Mesh(lightGeo, redLightMat);
        redLight.position.set(-0.32, 1.48, -0.2);
        group.add(redLight);

        const blueLight = new THREE.Mesh(lightGeo, blueLightMat);
        blueLight.position.set(0.32, 1.48, -0.2);
        group.add(blueLight);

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

    _spawnPoliceCar(playerPos) {
        const { group, redLightMat, blueLightMat } = this._createPoliceCarMesh();

        const angle = Math.random() * Math.PI * 2;
        const spawnDist = this.step * 1.2; // 約 60m 外出現
        const rawX = playerPos.x + Math.cos(angle) * spawnDist;
        const rawZ = playerPos.z + Math.sin(angle) * spawnDist;

        const roadX = Math.round(rawX / this.step) * this.step;
        const roadZ = Math.round(rawZ / this.step) * this.step;

        const shape = new CANNON.Box(new CANNON.Vec3(0.98, 0.56, 2.15));
        const body = new CANNON.Body({
            mass: 155,
            shape: shape,
            material: this.material,
            position: new CANNON.Vec3(roadX, 1.3, roadZ),
            linearDamping: 0.2,
            angularDamping: 0.4,
            allowSleep: false
        });
        body.angularFactor.set(0, 1, 0);
        this.world.addBody(body);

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

        // 最高同時出動 3 台警車（不會多到整條街塞死）
        const desiredCops = this.wantedLevel > 0 ? Math.min(3, this.wantedLevel) : 0;

        while (this.policeCars.length < desiredCops) {
            this._spawnPoliceCar(playerPos);
        }
        if (this.wantedLevel === 0 && this.policeCars.length > 0) {
            this._clearAllPolice();
        }

        const flashPhase = Math.floor(this.flashTimer * 8) % 2 === 0;
        let anyCopClose = false;

        for (let i = 0; i < this.policeCars.length; i++) {
            const cop = this.policeCars[i];
            cop.body.wakeUp();

            cop.redLightMat.color.setHex(flashPhase ? 0xff1111 : 0x440000);
            cop.blueLightMat.color.setHex(flashPhase ? 0x001144 : 0x1166ff);

            const pos = cop.body.position;
            const dx = playerPos.x - pos.x;
            const dz = playerPos.z - pos.z;
            const dist = Math.hypot(dx, dz);

            // 警戒範圍縮短為 45m（甩開一個街區轉角就算脫離視線）
            if (dist < 45) anyCopClose = true;

            // 警車速度調降為 16 ~ 23.5 m/s（玩家正常極速 28 m/s，直線或開 N2O 都能甩開）
            const chaseSpeed = 16 + this.wantedLevel * 1.5;
            const dirX = dx / (dist || 1);
            const dirZ = dz / (dist || 1);

            const vy = cop.body.velocity.y;
            cop.body.velocity.set(dirX * chaseSpeed, vy, dirZ * chaseSpeed);

            const targetYaw = Math.atan2(dirX, dirZ);
            const targetQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), targetYaw);
            cop.mesh.quaternion.slerp(targetQuat, 0.15);
            cop.body.quaternion.set(cop.mesh.quaternion.x, cop.mesh.quaternion.y, cop.mesh.quaternion.z, cop.mesh.quaternion.w);

            cop.mesh.position.set(pos.x, pos.y - 0.56, pos.z);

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

        // 逃脫冷卻：脫離警戒範圍 4 秒後直接解除所有警星
        if (this.wantedLevel > 0) {
            if (!anyCopClose) {
                this.evadeTimer += dt;
                if (this.evadeTimer >= this.evadeDuration) {
                    this.wantedLevel = 0;
                    this.evadeTimer = 0;
                }
            } else {
                this.evadeTimer = 0;
            }
        }

        // 更新通緝星級與逃脫倒數提示
        if (this.starsEl) {
            const filled = '★'.repeat(this.wantedLevel);
            const empty = '☆'.repeat(5 - this.wantedLevel);
            if (this.wantedLevel > 0) {
                if (anyCopClose) {
                    const activeColor = flashPhase ? '#ff3333' : '#3399ff';
                    this.starsEl.innerHTML = `<span style="color:${activeColor}">${filled}</span><span style="color:rgba(255,255,255,0.3)">${empty}</span>`;
                } else {
                    const remain = Math.max(0, this.evadeDuration - this.evadeTimer).toFixed(1);
                    const blinkColor = flashPhase ? '#ffffff' : 'rgba(255,255,255,0.4)';
                    this.starsEl.innerHTML = `<span style="color:${blinkColor}">${filled}</span><span style="color:rgba(255,255,255,0.3)">${empty}</span><div style="font-size:13px;color:#00ff88;letter-spacing:0;">逃脫中 ${remain}s</div>`;
                }
            } else {
                this.starsEl.innerHTML = `<span style="color:rgba(255,255,255,0.25)">${empty}</span>`;
            }
        }
    }
}
