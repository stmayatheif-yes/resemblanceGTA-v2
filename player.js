import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class Player {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        
        this.forwardVec = new CANNON.Vec3(0, 0, 1);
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
            position: new CANNON.Vec3(0, 1.5, 0),
            linearDamping: 0.08,   // 降低線性阻尼，讓物理推力順暢發揮
            angularDamping: 0.3,   // 適度旋轉阻尼，撞擊後車身能穩定回正
            allowSleep: false
        });
        
        this.body.angularFactor.set(0, 1, 0);
    }

    update(input) {
        this.body.wakeUp();

        const maxSpeed = input.boost ? 50 : 30;
        const acceleration = input.boost ? 100 : 65;
        const turnSpeed = 2.8;
        const grip = 5.0;

        // 1. 取得車頭前進方向與右側方向
        this.forwardVec.set(0, 0, 1);
        this.body.vectorToWorldFrame(this.forwardVec, this.forwardVec);

        this._rightVec.set(1, 0, 0);
        this.body.vectorToWorldFrame(this._rightVec, this._rightVec);

        // 2. 計算目前前進與側向速度
        const currentSpeed = this.body.velocity.dot(this.forwardVec);
        const lateralSpeed = this.body.velocity.dot(this._rightVec);

        // 3. 引擎推力（使用物理力，保留真實碰撞動量交換）
        if (input.y !== 0) {
            if (
                (input.y > 0 && currentSpeed < maxSpeed) ||
                (input.y < 0 && currentSpeed > -maxSpeed / 2)
            ) {
                this._forceVec.copy(this.forwardVec).scale(input.y * acceleration * this.body.mass);
                this.body.applyForce(this._forceVec, this.body.position);
            }
        }

        // 4. 側向抓地力（抑制側滑）
        this._lateralForceVec.copy(this._rightVec).scale(-lateralSpeed * grip * this.body.mass);
        this.body.applyForce(this._lateralForceVec, this.body.position);

        // 5. 放開油門後的自然滑行減速
        if (input.y === 0) {
            this.body.velocity.x *= 0.992;
            this.body.velocity.z *= 0.992;
        }

        // 6. 轉向控制
        const speedFactor = Math.min(Math.abs(currentSpeed) / 8, 1);
        if (Math.abs(currentSpeed) > 0.3) {
            const turnDirection = currentSpeed > 0 ? 1 : -1;
            this.body.angularVelocity.y = -input.x * turnSpeed * speedFactor * turnDirection;
        } else {
            this.body.angularVelocity.y = 0;
        }

        // 7. 同步視覺模型
        this.mesh.position.copy(this.body.position);
        this.mesh.quaternion.copy(this.body.quaternion);

        // 8. 掉出地圖重置
        if (this.body.position.y < -10) {
            this.body.position.set(0, 5, 0);
            this.body.velocity.set(0, 0, 0);
            this.body.angularVelocity.set(0, 0, 0);
        }
    }
}
