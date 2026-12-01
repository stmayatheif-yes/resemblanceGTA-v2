import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class TrafficManager {
    constructor(scene, world, cityStep, gridRadius, trafficMaterial) {
        this.scene = scene;
        this.world = world;
        this.step = cityStep;         // 50m
        this.gridRadius = gridRadius; // 4
        this.material = trafficMaterial;

        this.vehicles = [];
        this.carCount = 18;           // 城市內同時行駛的 AI 車輛數
        this.laneOffset = 3.2;        // 靠右行駛的車道中心偏移量 (m)
        this.maxCoord = this.gridRadius * this.step;

        // 四個標準行駛方向 (0: +Z南, 1: +X東, 2: -Z北, 3: -X西)
        this.directions = [
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(1, 0, 0),
            new THREE.Vector3(0, 0, -1),
            new THREE.Vector3(-1, 0, 0)
        ];

        this._spawnTraffic();
    }

    _createCarMesh(colorHex) {
        const group = new THREE.Group();

        // 車身
        const bodyGeo = new THREE.BoxGeometry(1.9, 0.75, 4.2);
        const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.3 });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = 0.55;
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        group.add(bodyMesh);

        // 車頂與車窗
        const roofGeo = new THREE.BoxGeometry(1.55, 0.65, 2.1);
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.2, metalness: 0.7 });
        const roofMesh = new THREE.Mesh(roofGeo, roofMat);
        roofMesh.position.set(0, 1.1, -0.2);
        roofMesh.castShadow = true;
        group.add(roofMesh);

        // 四顆輪胎
        const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12);
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
        [[-1.0, 0.38, 1.25], [1.0, 0.38, 1.25], [-1.0, 0.38, -1.25], [1.0, 0.38, -1.25]].forEach(pos => {
            const w = new THREE.Mesh(wheelGeo, wheelMat);
            w.rotation.z = Math.PI / 2;
            w.position.set(...pos);
            group.add(w);
        });

        // 車頭燈與尾燈（夜晚會自動亮起）
        const lampGeo = new THREE.BoxGeometry(0.32, 0.18, 0.08);
        const frontMat = new THREE.MeshBasicMaterial({ color: 0xdddddd });
        const rearMat = new THREE.MeshBasicMaterial({ color: 0x880000 });

        [-0.6, 0.6].forEach(x => {
            const fl = new THREE.Mesh(lampGeo, frontMat);
            fl.position.set(x, 0.6, 2.11);
            group.add(fl);

            const rl = new THREE.Mesh(lampGeo, rearMat);
            rl.position.set(x, 0.6, -2.11);
            group.add(rl);
        });

        this.scene.add(group);
        return { group, frontMat, rearMat };
    }

    // 根據道路網格與行駛方向計算精準的右側車道座標
    _getLanePosition(gx, gz, dirIndex, progressAlongRoad) {
        const dir = this.directions[dirIndex];
        // 右手向量 = dir × up(0,1,0) => (-dir.z, 0, dir.x)
        const rightX = -dir.z;
        const rightZ = dir.x;

        const baseX = gx * this.step + rightX * this.laneOffset;
        const baseZ = gz * this.step + rightZ * this.laneOffset;

        return new THREE.Vector3(
            baseX + dir.x * progressAlongRoad,
            1.2,
            baseZ + dir.z * progressAlongRoad
        );
    }

    _spawnTraffic() {
        const colors = [
            0xf1c40f, // 計程車黃
            0xecf0f1, // 珍珠白
            0x3498db, // 都會藍
            0x95a5a6, // 銀灰色
            0x2ecc71, // 翠綠色
            0xe67e22, // 橘褐色
            0x34495e  // 深鐵灰
        ];

        for (let i = 0; i < this.carCount; i++) {
            const colorHex = colors[i % colors.length];
            const { group, frontMat, rearMat } = this._createCarMesh(colorHex);

            // 隨機挑選十字路口與方向生成
            const gx = Math.floor(Math.random() * (this.gridRadius * 2 - 1)) - (this.gridRadius - 1);
            const gz = Math.floor(Math.random() * (this.gridRadius * 2 - 1)) - (this.gridRadius - 1);
            const dirIndex = Math.floor(Math.random() * 4);
            const offset = (Math.random() * 0.6 + 0.2) * this.step;

            const startPos = this._getLanePosition(gx, gz, dirIndex, offset);
            // 避開玩家出生點 (0, 0) 周圍 25m
            if (startPos.length() < 25) {
                startPos.x += this.step;
            }

            const shape = new CANNON.Box(new CANNON.Vec3(0.95, 0.55, 2.1));
            const body = new CANNON.Body({
                mass: 140,
                shape: shape,
                material: this.material,
                position: new CANNON.Vec3(startPos.x, startPos.y, startPos.z),
                linearDamping: 0.25,
                angularDamping: 0.5,
                allowSleep: false
            });
            body.angularFactor.set(0, 1, 0);

            const targetYaw = Math.atan2(this.directions[dirIndex].x, this.directions[dirIndex].z);
            body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), targetYaw);

            this.world.addBody(body);

            this.vehicles.push({
                mesh: group,
                body: body,
                frontMat: frontMat,
                rearMat: rearMat,
                dirIndex: dirIndex,
                baseSpeed: 11 + Math.random() * 4, // 巡航速度 11~15 m/s (約 40~55 KM/H)
                turnCooldown: 0,
                stuckTimer: 0
            });
        }
    }

    // 偵測前方是否有玩家或其他 AI 車輛
    _isObstacleAhead(car, playerPos) {
        const dir = this.directions[car.dirIndex];
        const pos = car.body.position;

        // 1. 檢查玩家車輛
        const dxP = playerPos.x - pos.x;
        const dzP = playerPos.z - pos.z;
        const forwardDistP = dxP * dir.x + dzP * dir.z;
        const sideDistP = Math.abs(dxP * (-dir.z) + dzP * dir.x);
        if (forwardDistP > 2.5 && forwardDistP < 15 && sideDistP < 2.8) {
            return true;
        }

        // 2. 檢查其他 AI 車輛
        for (let i = 0; i < this.vehicles.length; i++) {
            const other = this.vehicles[i];
            if (other === car) continue;

            const dx = other.body.position.x - pos.x;
            const dz = other.body.position.z - pos.z;
            const forwardDist = dx * dir.x + dz * dir.z;
            const sideDist = Math.abs(dx * (-dir.z) + dz * dir.x);

            if (forwardDist > 2.5 && forwardDist < 13 && sideDist < 2.5) {
                return true;
            }
        }
        return false;
    }

    update(dt, playerPos, isNight) {
        for (let i = 0; i < this.vehicles.length; i++) {
            const car = this.vehicles[i];
            car.body.wakeUp();

            if (car.turnCooldown > 0) car.turnCooldown -= dt;

            // 夜晚同步開啟車頭燈
            car.frontMat.color.setHex(isNight ? 0xffffcc : 0xcccccc);

            const pos = car.body.position;
            const dir = this.directions[car.dirIndex];

            // 1. 判斷是否進入十字路口中心區域，決定是否轉彎
            const modX = Math.abs(((pos.x % this.step) + this.step) % this.step);
            const modZ = Math.abs(((pos.z % this.step) + this.step) % this.step);
            const nearIntersectionX = modX < 4.5 || modX > this.step - 4.5;
            const nearIntersectionZ = modZ < 4.5 || modZ > this.step - 4.5;

            if (nearIntersectionX && nearIntersectionZ && car.turnCooldown <= 0) {
                // 抵達城市最外圍邊界時強制掉頭或轉向回城內
                const outOfBounds = Math.abs(pos.x) > this.maxCoord - 10 || Math.abs(pos.z) > this.maxCoord - 10;
                const action = outOfBounds ? 1 : Math.random();

                if (action < 0.25) {
                    // 左轉
                    car.dirIndex = (car.dirIndex + 1) % 4;
                    car.turnCooldown = 2.2;
                } else if (action < 0.5) {
                    // 右轉
                    car.dirIndex = (car.dirIndex + 3) % 4;
                    car.turnCooldown = 2.2;
                } else {
                    // 直行（設冷卻避免同一個路口重複判定）
                    car.turnCooldown = 1.5;
                }
            }

            // 2. 前方障礙物偵測（有車則煞車並亮起煞車燈）
            const blocked = this._isObstacleAhead(car, playerPos);
            const targetSpeed = blocked ? 0 : car.baseSpeed;
            car.rearMat.color.setHex(blocked ? 0xff1111 : 0x660000);

            // 3. 計算車道中心修正力（確保過彎或被撞偏後會自動對齊回右側車道）
            const currentDir = this.directions[car.dirIndex];
            const nearestRoadX = Math.round(pos.x / this.step) * this.step;
            const nearestRoadZ = Math.round(pos.z / this.step) * this.step;

            let laneAlignVelX = 0;
            let laneAlignVelZ = 0;

            if (currentDir.z !== 0) {
                // 沿 Z 軸行駛，修正 X 軸車道位置
                const desiredX = nearestRoadX + (-currentDir.z) * this.laneOffset;
                laneAlignVelX = (desiredX - pos.x) * 3.0;
            } else {
                // 沿 X 軸行駛，修正 Z 軸車道位置
                const desiredZ = nearestRoadZ + (currentDir.x) * this.laneOffset;
                laneAlignVelZ = (desiredZ - pos.z) * 3.0;
            }

            // 4. 更新速度與平滑車頭旋轉
            const vy = car.body.velocity.y;
            car.body.velocity.set(
                currentDir.x * targetSpeed + laneAlignVelX,
                vy,
                currentDir.z * targetSpeed + laneAlignVelZ
            );

            const targetYaw = Math.atan2(currentDir.x, currentDir.z);
            const targetQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), targetYaw);
            car.mesh.quaternion.slerp(targetQuat, 0.12);
            car.body.quaternion.set(car.mesh.quaternion.x, car.mesh.quaternion.y, car.mesh.quaternion.z, car.mesh.quaternion.w);

            // 5. 同步視覺位置與掉出地圖防呆
            car.mesh.position.set(pos.x, pos.y - 0.55, pos.z);

            if (pos.y < -10) {
                car.body.position.set(0, 3, this.step);
                car.body.velocity.set(0, 0, 0);
            }
        }
    }
        }
