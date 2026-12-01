import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class City {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;

        // 城市網格參數設定
        this.gridRadius = 4;       // 半徑格數 (4 代表 9x9 個街區，總範圍約 450m x 450m)
        this.blockSize = 36;       // 單一街區大小 (m)
        this.roadWidth = 14;       // 雙向馬路寬度 (m)
        this.step = this.blockSize + this.roadWidth; // 50m 一個循環單元

        this._buildGroundAndRoads();
        this._buildRoadMarkings();
        this._buildBuildings();
    }

    // 1. 鋪設柏油路底層與人行道街區基座
    _buildGroundAndRoads() {
        const totalSize = (this.gridRadius * 2 + 2) * this.step;

        // 柏油路面 (作為整個城市的底板)
        const roadGeo = new THREE.PlaneGeometry(totalSize, totalSize);
        const roadMat = new THREE.MeshStandardMaterial({ 
            color: 0x2c2e33, 
            roughness: 0.85, 
            metalness: 0.1 
        });
        const roadMesh = new THREE.Mesh(roadGeo, roadMat);
        roadMesh.rotation.x = -Math.PI / 2;
        roadMesh.receiveShadow = true;
        this.scene.add(roadMesh);

        // 街區人行道水泥基座 (比路面高出 0.15m，做出路緣石立體感)
        const blockCount = (this.gridRadius * 2 + 1) ** 2;
        const sidewalkGeo = new THREE.BoxGeometry(this.blockSize, 0.3, this.blockSize);
        const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x8a8d91, roughness: 0.9 });
        const sidewalkInstanced = new THREE.InstancedMesh(sidewalkGeo, sidewalkMat, blockCount);
        sidewalkInstanced.receiveShadow = true;

        const dummy = new THREE.Object3D();
        let idx = 0;

        // 街區中心偏移半個 step，確保 (0, 0) 原點是十字路口
        for (let gx = -this.gridRadius; gx <= this.gridRadius; gx++) {
            for (let gz = -this.gridRadius; gz <= this.gridRadius; gz++) {
                const centerX = (gx + 0.5) * this.step;
                const centerZ = (gz + 0.5) * this.step;

                dummy.position.set(centerX, 0.15, centerZ);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                sidewalkInstanced.setMatrixAt(idx++, dummy.matrix);
            }
        }

        sidewalkInstanced.instanceMatrix.needsUpdate = true;
        this.scene.add(sidewalkInstanced);
    }

    // 2. 使用 InstancedMesh 繪製道路中央黃色雙實線與白色分隔線
    _buildRoadMarkings() {
        const linePositions = [];
        const range = this.gridRadius + 1;

        for (let i = -range; i <= range; i++) {
            const roadCoord = i * this.step;

            // 沿著 Z 軸方向的道路標線
            for (let z = -range * this.step; z <= range * this.step; z += 6) {
                // 避開十字路口中央
                if (Math.abs(z % this.step) > this.roadWidth * 0.55) {
                    linePositions.push({ x: roadCoord, z: z, rotY: 0 });
                }
            }

            // 沿著 X 軸方向的道路標線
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

    // 3. 在每個街區生成 4 棟隨機高度與色調的建築物 + 物理剛體
    _buildBuildings() {
        const buildingsData = [];
        const palette = [
            0x4a6b82, // 鋼鐵藍
            0x7a8b99, // 灰藍玻璃
            0x9e8c78, // 暖灰石材
            0x5c6670, // 深岩灰
            0xb5a695, // 淺米白建築
            0x3b4d5e  // 摩天大樓深藍
        ];

        // 預先計算所有建築的座標與尺寸
        for (let gx = -this.gridRadius; gx <= this.gridRadius; gx++) {
            for (let gz = -this.gridRadius; gz <= this.gridRadius; gz++) {
                const blockCenterX = (gx + 0.5) * this.step;
                const blockCenterZ = (gz + 0.5) * this.step;

                // 每個街區切分為 2x2 四個象限，各自蓋一棟建築（留出人行道邊緣）
                const offsets = [
                    [-8.5, -8.5],
                    [8.5, -8.5],
                    [-8.5, 8.5],
                    [8.5, 8.5]
                ];

                offsets.forEach(([ox, oz]) => {
                    // 隨機留約 10% 空地作為城市廣場/停車場，增加視覺變化
                    if (Math.random() < 0.1) return;

                    const width = 12 + Math.random() * 3.5;
                    const depth = 12 + Math.random() * 3.5;
                    // 越靠近市中心，大樓越高
                    const distFromCenter = Math.hypot(gx, gz);
                    const maxHeight = Math.max(22, 65 - distFromCenter * 8);
                    const height = 14 + Math.random() * maxHeight;

                    const x = blockCenterX + ox;
                    const z = blockCenterZ + oz;
                    const colorHex = palette[Math.floor(Math.random() * palette.length)];

                    buildingsData.push({ x, z, width, height, depth, colorHex });
                });
            }
        }

        // 建立單位立方體 (1x1x1)，透過 InstancedMesh 的 scale 縮放成不同尺寸大樓
        const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
        const buildingMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.5,
            metalness: 0.25
        });

        const buildingInstanced = new THREE.InstancedMesh(buildingGeo, buildingMat, buildingsData.length);
        buildingInstanced.castShadow = true;
        buildingInstanced.receiveShadow = true;

        const dummy = new THREE.Object3D();
        const color = new THREE.Color();

        buildingsData.forEach((b, i) => {
            // 視覺網格矩陣
            dummy.position.set(b.x, b.height / 2 + 0.3, b.z);
            dummy.scale.set(b.width, b.height, b.depth);
            dummy.updateMatrix();
            buildingInstanced.setMatrixAt(i, dummy.matrix);

            // 獨立建築顏色
            color.setHex(b.colorHex);
            buildingInstanced.setColorAt(i, color);

            // 物理靜態剛體 (mass: 0 代表不可移動的建築牆壁)
            const shape = new CANNON.Box(new CANNON.Vec3(b.width / 2, b.height / 2, b.depth / 2));
            const body = new CANNON.Body({
                mass: 0,
                shape: shape,
                position: new CANNON.Vec3(b.x, b.height / 2 + 0.3, b.z)
            });
            this.world.addBody(body);
        });

        buildingInstanced.instanceMatrix.needsUpdate = true;
        if (buildingInstanced.instanceColor) buildingInstanced.instanceColor.needsUpdate = true;
        this.scene.add(buildingInstanced);
    }
}
