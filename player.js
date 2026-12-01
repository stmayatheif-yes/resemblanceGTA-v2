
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

        // 除錯資訊
        this.debugEl = document.createElement('div');
        this.debugEl.style.cssText =
            'position:fixed;top:60px;left:10px;' +
            'background:rgba(0,0,0,0.7);color:#0f0;' +
            'font-family:monospace;padding:8px;' +
            'font-size:12px;z-index:999;pointer-events:none;';

        document.body.appendChild(this.debugEl);
    }

    // =========================
    // 1. 車輛外觀
    // =========================

    _createVisualModel() {
        this.mesh = new THREE.Group();

        const bodyGeo = new THREE.BoxGeometry(2, 0.8, 4.5);

        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0xff2222,
            metalness: 0.6,
            roughness: 0.4
        });

        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);

        bodyMesh.position.y = 0.6;
        bodyMesh.castShadow = true;

        this.mesh.add(bodyMesh);

        const roofGeo = new THREE.BoxGeometry(1.6, 0.7, 2.2);

        const roofMat = new THREE.MeshStandardMaterial({
            color: 0x222222,
            metalness: 0.8,
            roughness: 0.2
        });

        const roofMesh = new THREE.Mesh(roofGeo, roofMat);

        roofMesh.position.y = 1.15;
        roofMesh.position.z = -0.3;
        roofMesh.castShadow = true;

        this.mesh.add(roofMesh);

        const wheelGeo = new THREE.CylinderGeometry(
            0.4, 0.4, 0.3, 16
        );

        const wheelMat = new THREE.MeshStandardMaterial({
            color: 0x111111
        });

        const wheelPositions = [
            [-1.1, 0.4, 1.3],
            [1.1, 0.4, 1.3],
            [-1.1, 0.4, -1.3],
            [1.1, 0.4, -1.3]
        ];

        wheelPositions.forEach(pos => {
            const wheel = new THREE.Mesh(wheelGeo, wheelMat);

            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(...pos);
            wheel.castShadow = true;

            this.mesh.add(wheel);
        });

        this.scene.add(this.mesh);
    }

    // =========================
    // 2. 車輛物理
    // =========================

    _createPhysicsBody() {
        const shape = new CANNON.Box(
            new CANNON.Vec3(1, 0.6, 2.25)
        );

        this.body = new CANNON.Body({
            mass: 150,
            shape: shape,
            position: new CANNON.Vec3(0, 1.5, 0),

            linearDamping: 0.08,
            angularDamping: 0.3,

            allowSleep: false
        });

        // 限制翻車，只允許 Y 軸旋轉
        this.body.angularFactor.set(0, 1, 0);
    }

    // =========================
    // 3. 車輛控制
    // =========================

    update(input) {
        this.body.wakeUp();

        const dt = 1 / 60;

        const maxSpeed = input.boost ? 50 : 30;

        const acceleration = input.boost ? 100 : 65;

        const reverseAcceleration = 45;

        const turnSpeed = 2.8;

        const grip = 5.0;

        // 取得車頭方向
        this.forwardVec.set(0, 0, 1);

        this.body.vectorToWorldFrame(
            this.forwardVec,
            this.forwardVec
        );

        // 取得車輛右側方向
        this._rightVec.set(1, 0, 0);

        this.body.vectorToWorldFrame(
            this._rightVec,
            this._rightVec
        );

        // 計算速度
        const currentSpeed = this.body.velocity.dot(
            this.forwardVec
        );

        const lateralSpeed = this.body.velocity.dot(
            this._rightVec
        );

        // =========================
        // 4. 引擎推力
        // =========================

        if (input.y !== 0) {
            const pushingForward = input.y > 0;

            const canAccelerate = pushingForward
                ? currentSpeed < maxSpeed
                : currentSpeed > -maxSpeed / 2;

            if (canAccelerate) {
                const enginePower = pushingForward
                    ? acceleration
                    : reverseAcceleration;

                this._forceVec.copy(this.forwardVec);

                this._forceVec.scale(
                    input.y *
                    enginePower *
                    this.body.mass
                );

                this.body.applyForce(
                    this._forceVec,
                    this.body.position
                );
            }
        }

        // =========================
        // 5. 側向抓地力
        // =========================

        this._lateralForceVec.copy(this._rightVec);

        this._lateralForceVec.scale(
            -lateralSpeed *
            grip *
            this.body.mass
        );

        this.body.applyForce(
            this._lateralForceVec,
            this.body.position
        );

        // =========================
        // 6. 自然減速
        // =========================

        if (input.y === 0) {
            const braking = 0.8;

            this._forceVec.copy(this.forwardVec);

            this._forceVec.scale(
                -currentSpeed *
                braking *
                this.body.mass
            );

            this.body.applyForce(
                this._forceVec,
                this.body.position
            );
        }

        // =========================
        // 7. 速度限制
        // =========================

        const horizontalSpeed = Math.sqrt(
            this.body.velocity.x ** 2 +
            this.body.velocity.z ** 2
        );

        if (horizontalSpeed > maxSpeed * 1.15) {
            const scale = (maxSpeed * 1.15) /
                horizontalSpeed;

            this.body.velocity.x *= scale;
            this.body.velocity.z *= scale;
        }

        // =========================
        // 8. 轉向
        // =========================

        const speedFactor = Math.min(
            Math.abs(currentSpeed) / 8,
            1
        );

        if (Math.abs(currentSpeed) > 0.3) {
            const turnDirection =
                currentSpeed > 0 ? 1 : -1;

            this.body.angularVelocity.y =
                -input.x *
                turnSpeed *
                speedFactor *
                turnDirection;
        } else {
            this.body.angularVelocity.y = 0;
        }

        // =========================
        // 9. 同步模型
        // =========================

        this.mesh.position.copy(this.body.position);

        this.mesh.quaternion.copy(this.body.quaternion);

        // =========================
        // 10. 除錯資訊
        // =========================

        if (this.debugEl) {
            const speed = Math.sqrt(
                this.body.velocity.x ** 2 +
                this.body.velocity.z ** 2
            );

            this.debugEl.innerHTML =
                `Input: X=${input.x.toFixed(1)}, Y=${input.y.toFixed(1)}` +
                ` | Speed: ${speed.toFixed(1)}` +
                ` | Pos: (${this.body.position.x.toFixed(1)}, ` +
                `${this.body.position.z.toFixed(1)})`;
        }

        // =========================
        // 11. 掉出地圖重置
        // =========================

        if (this.body.position.y < -10) {
            this.body.position.set(0, 5, 0);

            this.body.velocity.set(0, 0, 0);

            this.body.angularVelocity.set(0, 0, 0);

            this.body.quaternion.set(0, 0, 0, 1);

            this.body.wakeUp();
        }
    }
}
