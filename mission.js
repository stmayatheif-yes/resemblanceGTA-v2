import * as THREE from 'three';

export class MissionManager {
    constructor(scene, cityStep, gridRadius) {
        this.scene = scene;
        this.step = cityStep;
        this.gridRadius = gridRadius;

        this.state = 'IDLE'; // 'IDLE' (等待接取) | 'ACTIVE' (任務進行中)
        this.money = 0;
        this.timeLeft = 0;
        this.reward = 500;
        this.targetPos = new THREE.Vector3();

        this._createMarkerMesh();
        this._createHUD();
        this.spawnStartMarker();
    }

    // 建立發光任務光柱與旋轉光環
    _createMarkerMesh() {
        this.markerGroup = new THREE.Group();

        const pillarGeo = new THREE.CylinderGeometry(3.5, 3.5, 25, 24, 1, true);
        this.pillarMat = new THREE.MeshBasicMaterial({
            color: 0x00ff88,
            transparent: true,
            opacity: 0.35,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const pillar = new THREE.Mesh(pillarGeo, this.pillarMat);
        pillar.position.y = 12.5;
        this.markerGroup.add(pillar);

        const ringGeo = new THREE.RingGeometry(2.5, 3.8, 32);
        this.ringMat = new THREE.MeshBasicMaterial({
            color: 0x00ff88,
            side: THREE.DoubleSide
        });
        this.ring = new THREE.Mesh(ringGeo, this.ringMat);
        this.ring.rotation.x = -Math.PI / 2;
        this.ring.position.y = 0.1;
        this.markerGroup.add(this.ring);

        this.scene.add(this.markerGroup);
    }

    // 建立金錢、任務提示與小地圖方位點 UI
    _createHUD() {
        // 左上角金錢與時間狀態欄
        this.hudEl = document.createElement('div');
        this.hudEl.style.cssText = `
            position: absolute; top: 15px; left: 15px;
            color: white; font-family: 'Courier New', monospace;
            background: rgba(0, 0, 0, 0.65); padding: 10px 15px;
            border-radius: 10px; border-left: 4px solid #00ff88;
            z-index: 25; pointer-events: none; line-height: 1.5;
        `;
        document.body.appendChild(this.hudEl);

        // 畫面中央任務結果橫幅
        this.bannerEl = document.createElement('div');
        this.bannerEl.style.cssText = `
            position: absolute; top: 28%; left: 50%; transform: translate(-50%, -50%);
            color: #ffd700; font-family: Arial, sans-serif; font-size: 32px; font-weight: bold;
            text-shadow: 0 3px 10px rgba(0,0,0,0.9);
            z-index: 40; pointer-events: none; opacity: 0; transition: opacity 0.4s;
        `;
        document.body.appendChild(this.bannerEl);

        // 附著在小地圖圓框上的目標方位指示點
        const minimapBorder = document.getElementById('minimap-border');
        this.blipEl = document.createElement('div');
        this.blipEl.style.cssText = `
            position: absolute; width: 10px; height: 10px; border-radius: 50%;
            background: #00ff88; border: 2px solid white;
            transform: translate(-50%, -50%); box-shadow: 0 0 6px #00ff88;
        `;
        if (minimapBorder) minimapBorder.appendChild(this.blipEl);
    }

    _showBanner(text, color = '#ffd700') {
        this.bannerEl.textContent = text;
        this.bannerEl.style.color = color;
        this.bannerEl.style.opacity = '1';
        clearTimeout(this._bannerTimer);
        this._bannerTimer = setTimeout(() => {
            this.bannerEl.style.opacity = '0';
        }, 2500);
    }

    // 在十字路口隨機挑選一個座標
    _getRandomIntersection(minDistFrom = null) {
        let pos = new THREE.Vector3();
        for (let tries = 0; tries < 20; tries++) {
            const gx = Math.floor(Math.random() * (this.gridRadius * 2 - 1)) - (this.gridRadius - 1);
            const gz = Math.floor(Math.random() * (this.gridRadius * 2 - 1)) - (this.gridRadius - 1);
            pos.set(gx * this.step, 0, gz * this.step);
            if (!minDistFrom || pos.distanceTo(minDistFrom) >= this.step * 2.5) {
                break;
            }
        }
        return pos;
    }

    // 生成綠色「任務接取點」
    spawnStartMarker() {
        this.state = 'IDLE';
        this.targetPos.copy(this._getRandomIntersection());
        // 首次任務固定在玩家前方第一個路口，方便直接看到
        if (this.money === 0 && !this._firstSpawned) {
            this.targetPos.set(0, 0, this.step);
            this._firstSpawned = true;
        }
        this.markerGroup.position.copy(this.targetPos);
        this.pillarMat.color.setHex(0x00ff88);
        this.ringMat.color.setHex(0x00ff88);
        if (this.blipEl) {
            this.blipEl.style.background = '#00ff88';
            this.blipEl.style.boxShadow = '0 0 6px #00ff88';
        }
    }

    // 開始限時送達任務（金色終點）
    startMission(playerPos) {
        this.state = 'ACTIVE';
        this.targetPos.copy(this._getRandomIntersection(playerPos));
        const dist = playerPos.distanceTo(this.targetPos);
        this.timeLeft = Math.max(18, Math.round(dist / 12)); // 依距離動態計算秒數
        this.reward = Math.round(dist * 3);

        this.markerGroup.position.copy(this.targetPos);
        this.pillarMat.color.setHex(0xffcc00);
        this.ringMat.color.setHex(0xffcc00);
        if (this.blipEl) {
            this.blipEl.style.background = '#ffcc00';
            this.blipEl.style.boxShadow = '0 0 8px #ffcc00';
        }
        this._showBanner(`限時任務開始！報酬 $${this.reward}`, '#00ff88');
    }

    update(dt, playerPos, mapRadius) {
        // 光環脈衝動畫
        const pulse = 1 + Math.sin(performance.now() * 0.005) * 0.1;
        this.ring.scale.set(pulse, pulse, 1);

        const dist = Math.hypot(playerPos.x - this.targetPos.x, playerPos.z - this.targetPos.z);

        if (this.state === 'IDLE') {
            if (dist < 4.5) {
                this.startMission(playerPos);
            }
        } else if (this.state === 'ACTIVE') {
            this.timeLeft -= dt;
            if (dist < 4.5) {
                // 任務成功
                this.money += this.reward;
                this._showBanner(`任務完成！+$${this.reward}`, '#ffd700');
                this.spawnStartMarker();
            } else if (this.timeLeft <= 0) {
                // 任務超時失敗
                this._showBanner('任務失敗：時間到！', '#ff4444');
                this.spawnStartMarker();
            }
        }

        // 更新左上角 HUD 文字
        if (this.hudEl) {
            const statusText = this.state === 'IDLE'
                ? `<span style="color:#00ff88">● 前往綠色光柱接任務 (${Math.round(dist)}m)</span>`
                : `<span style="color:#ffcc00">★ 限時抵達終點: ${this.timeLeft.toFixed(1)}s (${Math.round(dist)}m)</span>`;
            this.hudEl.innerHTML = `<div style="font-size:20px;font-weight:bold;color:#85bb65">$${this.money}</div>${statusText}`;
        }

        // 更新小地圖目標點位置（超出小地圖半徑時貼齊圓框邊緣導航）
        if (this.blipEl) {
            const dx = this.targetPos.x - playerPos.x;
            const dz = this.targetPos.z - playerPos.z;
            const d = Math.hypot(dx, dz);
            const clampedDist = Math.min(d, mapRadius * 0.92);
            const angle = Math.atan2(dz, dx);
            const normX = (Math.cos(angle) * clampedDist) / mapRadius; // -1 ~ 1
            const normZ = (Math.sin(angle) * clampedDist) / mapRadius; // -1 ~ 1

            this.blipEl.style.left = `${50 + normX * 50}%`;
            this.blipEl.style.top = `${50 + normZ * 50}%`;
        }
    }
}
