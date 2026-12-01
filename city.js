import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class City {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;

        this.gridRadius = 4;       // 9x9 個街區
        this.blockSize = 36;       // 單一街區大小 (m)
        this.roadWidth = 14;       // 雙向馬路寬度 (m)
        this.step = this.blockSize + this.roadWidth; // 50m

        this._buildGroundAndRoads();
        this._buildRoadMarkings();
        this._buildBuildings();
        this._buildStreetProps();
    }

    _buildGroundAndRoads() {
        const totalSize = (this.gridRadius * 2 + 2) * this.step;

        const roadGeo = new THREE.PlaneGeometry(totalSize, totalSize);
        const roadMat = new THREE.MeshStandardMaterial({ 
            color: 0x2c2e33, roughness: 0.85, metalness: 0.1 
        });
        const roadMesh = new THREE.Mesh(roadGeo, roadMat);
        roadMesh.rotation.x = -Math.PI / 2;
        roadMesh.receiveShadow = true;
        this.scene.add(roadMesh);

        const blockCount = (this.gridRadius * 2 + 1) ** 2;
        const sidewalkGeo = new THREE.BoxGeometry(this.blockSize, 0.3, this.blockSize);
        const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x8a8d91, roughness: 0.9 });
        const sidewalkInstanced = new THREE.InstancedMesh(sidewalkGeo, sidewalkMat, blockCount);
        sidewalkInstanced.receiveShadow = true;

        const dummy = new THREE.Object3D();
        let idx = 0;

        for (let gx = -this.gridRadius; gx <= this.gridRadius; gx++) {
            for (let gz = -this.gridRadius; gz <= this.gridRadius; gz++) {
                dummy.position.set((gx + 0.5) * this.step, 0.15, (gz + 0.5) * this.step);
                dummy.updateMatrix();
                sidewalkInstanced.setMatrixAt(idx++, dummy.matrix);
            }
        }
        sidewalkInstanced.instanceMatrix.needsUpdate = true;
        this.scene.add(sidewalkInstanced);
    }

    _buildRoadMarkings() {
        const linePositions = [];
        const range = this.gridRadius + 1;

        for (let i = -range; i <= range; i++) {
            const roadCoord = i * this.step;
            for (let z = -range * this.step; z <= range * this.step; z += 6) {
                if (Math.abs(z % this.step) > this.roadWidth * 0.55) {
                    linePositions.push({ x: roadCoord, z: z, rotY: 0 });
                }
            }
            for (let x = -range * this.step; x <= range * this.step; x += 6) {
                if (Math.abs(x % this.step) > this.roadWidth * 0.55) {
                    linePositions.push({ x: x, z: roadCoord, rotY: Math.PI / 2 });
                }
            }
        }

        const lineGeo = new THREE.PlaneGeometry(0.35, 3);
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xf5c542 });
        const lineInstanced = new THREE.InstancedMesh(lineGeo, lineMat, linePositions.length);

        const dummy = new THREE.Object3D();
        linePositions.forEach((pos, index) => {
            dummy.position.set(pos.x, 0.03, pos.z);
            dummy.rotation.set(-Math.PI / 2, 0, pos.rotY);
            dummy.updateMatrix();
            lineInstanced.setMatrixAt(index, dummy.matrix);
        });
        lineInstanced.instanceMatrix.needsUpdate = true;
        this.scene.add(lineInstanced);
    }

    // 程式化生成建築窗戶貼圖（支援夜晚亮燈效果）
    _createWindowTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 64, 128);

        for (let y = 8; y < 120; y += 16) {
            for (let x = 8; x < 56; x += 14) {
                if (Math.random() > 0.35) {
                    ctx.fillStyle = Math.random() > 0.2 ? '#ffeaa7' : '#74b9ff';
                    ctx.fillRect(x, y, 8, 10);
                }
            }
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2, 4);
        return tex;
    }

    _buildBuildings() {
        const buildingsData = [];
        const palette = [0x4a6b82, 0x7a8b99, 0x9e8c78, 0x5c6670, 0xb5a695, 0x3b4d5e];

        for (let gx = -this.gridRadius; gx <= this.gridRadius; gx++) {
            for (let gz = -this.gridRadius; gz <= this.gridRadius; gz++) {
                const blockCenterX = (gx + 0.5) * this.step;
                const blockCenterZ = (gz + 0.5) * this.step;
                const offsets = [[-8.5, -8.5], [8.5, -8.5], [-8.5, 8.5], [8.5, 8.5]];

                offsets.forEach(([ox, oz]) => {
                    if (Math.random() < 0.1) return;
                    const width = 12 + Math.random() * 3.5;
                    const depth = 12 + Math.random() * 3.5;
                    const distFromCenter = Math.hypot(gx, gz);
                    const maxHeight = Math.max(22, 65 - distFromCenter * 8);
                    const height = 14 + Math.random() * maxHeight;

                    buildingsData.push({
                        x: blockCenterX + ox,
                        z: blockCenterZ + oz,
                        width, height, depth,
                        colorHex: palette[Math.floor(Math.random() * palette.length)]
                    });
                });
            }
        }

        const windowTex = this._createWindowTexture();
        const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
        this.buildingMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.5,
            metalness: 0.25,
            emissive: new THREE.Color(0xffdd88),
            emissiveMap: windowTex,
            emissiveIntensity: 0 // 白天窗戶不發光，夜晚自動亮起
        });

        const buildingInstanced = new THREE.InstancedMesh(buildingGeo, this.buildingMat, buildingsData.length);
        buildingInstanced.castShadow = true;
        buildingInstanced.receiveShadow = true;

        const dummy = new THREE.Object3D();
        const color = new THREE.Color();

        buildingsData.forEach((b, i) => {
            dummy.position.set(b.x, b.height / 2 + 0.3, b.z);
            dummy.scale.set(b.width, b.height, b.depth);
            dummy.updateMatrix();
            buildingInstanced.setMatrixAt(i, dummy.matrix);

            color.setHex(b.colorHex);
            buildingInstanced.setColorAt(i, color);

            const shape = new CANNON.Box(new CANNON.Vec3(b.width / 2, b.height / 2, b.depth / 2));
            this.world.addBody(new CANNON.Body({
                mass: 0,
                shape: shape,
                position: new CANNON.Vec3(b.x, b.height / 2 + 0.3, b.z)
            }));
        });

        buildingInstanced.instanceMatrix.needsUpdate = true;
        if (buildingInstanced.instanceColor) buildingInstanced.instanceColor.needsUpdate = true;
        this.scene.add(buildingInstanced);
    }

    // 4. 使用 InstancedMesh 批次生成路燈與行道樹
    _buildStreetProps() {
        const lampPositions = [];
        const treePositions = [];
        const edge = this.blockSize / 2 - 1.2; // 放在人行道邊緣

        for (let gx = -this.gridRadius; gx <= this.gridRadius; gx++) {
            for (let gz = -this.gridRadius; gz <= this.gridRadius; gz++) {
                const cx = (gx + 0.5) * this.step;
                const cz = (gz + 0.5) * this.step;

                // 四個街角放路燈
                lampPositions.push(
                    { x: cx - edge, z: cz - edge },
                    { x: cx + edge, z: cz - edge },
                    { x: cx - edge, z: cz + edge },
                    { x: cx + edge, z: cz + edge }
                );

                // 四邊中點放行道樹
                treePositions.push(
                    { x: cx, z: cz - edge },
                    { x: cx, z: cz + edge },
                    { x: cx - edge, z: cz },
                    { x: cx + edge, z: cz }
                );
            }
        }

        const dummy = new THREE.Object3D();

        // 路燈燈桿
        const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 6.5, 8);
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.7 });
        const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);

        // 路燈發光燈罩（夜晚自動變亮）
        const bulbGeo = new THREE.SphereGeometry(0.45, 8, 8);
        this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xcccccc });
        const bulbInst = new THREE.InstancedMesh(bulbGeo, this.bulbMat, lampPositions.length);

        lampPositions.forEach((p, i) => {
            dummy.position.set(p.x, 3.55, p.z);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            poleInst.setMatrixAt(i, dummy.matrix);

            dummy.position.set(p.x, 6.9, p.z);
            dummy.updateMatrix();
            bulbInst.setMatrixAt(i, dummy.matrix);
        });
        poleInst.instanceMatrix.needsUpdate = true;
        bulbInst.instanceMatrix.needsUpdate = true;
        this.scene.add(poleInst, bulbInst);

        // 行道樹樹幹與樹冠
        const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2.5, 6);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033 });
        const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);

        const crownGeo = new THREE.DodecahedronGeometry(1.8, 0);
        const crownMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.8 });
        const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
        crownInst.castShadow = true;

        treePositions.forEach((p, i) => {
            dummy.position.set(p.x, 1.55, p.z);
            dummy.updateMatrix();
            trunkInst.setMatrixAt(i, dummy.matrix);

            dummy.position.set(p.x, 3.8, p.z);
            dummy.updateMatrix();
            crownInst.setMatrixAt(i, dummy.matrix);
        });
        trunkInst.instanceMatrix.needsUpdate = true;
        crownInst.instanceMatrix.needsUpdate = true;
        this.scene.add(trunkInst, crownInst);
    }

    // 根據夜晚程度 (0 = 正午, 1 = 深夜) 切換城市燈光
    updateNightFactor(nightFactor) {
        if (this.buildingMat) {
            this.buildingMat.emissiveIntensity = nightFactor * 1.1;
        }
        if (this.bulbMat) {
            this.bulbMat.color.setHex(nightFactor > 0.45 ? 0xffe066 : 0xbbbbbb);
        }
    }
}
