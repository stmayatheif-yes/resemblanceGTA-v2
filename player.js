import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class Player {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        
        this.forwardVec = new CANNON.Vec3(0, 0, 1); // 改為公開屬性，方便 main.js 讀取相機角度
        this._rightVec = new CANNON.Vec3(1, 0, 0);
        this._forceVec = new CANNON.Vec3();
        this._lateralForceVec = new CANNON.Vec3();
        
        this._createVisualModel();
        this._createPhysicsBody();
        
        this.world.addBody(this.body);
    }

    _createVisualModel() {
        this.mesh = new THREE.Group();

        const bodyGeo = new THREE.BoxGeometry(2, 0.8, 4.5);
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff2222, metalness: 0.6, roughness: 0.4 });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = 0.6;
        bodyMesh.castShadow = true;
        this.mesh.add(bodyMesh);

        const roofGeo = new THREE.BoxGeometry(1.6, 0.7, 2.2);
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.2 });
        const roofMesh = new THREE.Mesh(roofGeo, roofMat);
        roofMesh.position.y = 1.15;
        roofMesh.position.z = -0.3;
        roofMesh.castShadow = true;
        this.mesh.add(roofMesh);

        const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16);
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
        const wheelPositions = [[-1.1, 0.4, 1.3], [1.1, 0.4, 1.3], [-1.1, 0.4, -1.3], [1.1, 0.4, -1.3]];
        
        wheelPositions.forEach(pos => {
            const wheel = new THREE.Mesh(wheelGeo, wheelMat);
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(...pos);
            wheel.castShadow = true;
            this.mesh.add(wheel);
        });

        this.scene.add(this.mesh);
    }

    _createPhysicsBody() {
        const shape = new CANNON.Box(new CANNON.Vec3(1, 0.6, 2.25));
        this.body = new CANNON.Body({
            mass: 150,
            shape: shape,
            position: new CANNON.Vec3(0, 2, 0),
            linearDamping: 0.3
            allowSleep: false
        });
        
        this.body.angularFactor.set(0, 1, 0);
    }

    update(input) {
        const maxSpeed = input.boost ? 50 : 30;
        const acceleration = input.boost ? 80 : 45;
        const turnSpeed = 2.5;
        const grip = 5.0; // 輪胎側向抓地力（數值越大越不打滑，想甩尾可調降至 2.5~3.5）

        // 1. 取得世界座標下的車頭前進方向與右側方向
        this.forwardVec.set(0, 0, 1);
        this.body.vectorToWorldFrame(this.forwardVec, this.forwardVec);

        this._rightVec.set(1, 0, 0);
        this.body.vectorToWorldFrame(this._rightVec, this._rightVec);

        // 2. 計算前進速度與側向滑移速度
        const currentSpeed = this.body.velocity.dot(this.forwardVec);
        const lateralSpeed = this.body.velocity.dot(this._rightVec);

        // 3. 施加側向摩擦力（消除像氣墊船一樣的橫向漂移）
        this._lateralForceVec.copy(this._rightVec).scale(-lateralSpeed * this.body.mass * grip);
        this.body.applyForce(this._lateralForceVec);

        // 4. 前進 / 倒車推力
        if (input.y !== 0) {
            if ((input.y > 0 && currentSpeed < maxSpeed) || (input.y < 0 && currentSpeed > -maxSpeed / 2)) {
                const forceMag = acceleration * input.y * this.body.mass;
                this._forceVec.copy(this.forwardVec).scale(forceMag);
                this.body.applyForce(this._forceVec);
            }
        }

        // 5. 轉向控制
        const speedFactor = Math.min(Math.abs(currentSpeed) / 10, 1);
        if (Math.abs(currentSpeed) > 0.5) {
            const turnDirection = currentSpeed > 0 ? 1 : -1;
            this.body.angularVelocity.y = -input.x * turnSpeed * speedFactor * turnDirection;
        } else {
            this.body.angularVelocity.y *= 0.9;
        }

        // 6. 同步視覺模型
        this.mesh.position.copy(this.body.position);
        this.mesh.quaternion.copy(this.body.quaternion);
        
        // 掉出地圖重置
        if (this.body.position.y < -10) {
            this.body.position.set(0, 5, 0);
            this.body.velocity.set(0, 0, 0);
            this.body.angularVelocity.set(0, 0, 0);
        }
    }
}
