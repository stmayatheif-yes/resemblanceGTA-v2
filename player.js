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

        // 建立除錯狀態顯示（確認按鍵與速度是否有進來）
        this.debugEl = document.createElement('div');
        this.debugEl.style.cssText = 'position:fixed;top:60px;left:10px;background:rgba(0,0,0,0.7);color:#0f0;font-family:monospace;padding:8px;font-size:12px;z-index:999;pointer-events:none;';
        document.body.appendChild(this.debugEl);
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
            linearDamping: 0.3,
            allowSleep: false
        });
        
        // 鎖定 X 與 Z 軸旋轉，防止翻車
        this.body.angularFactor.set(0, 1, 0);
    }

    update(input) {
        // 強制喚醒剛體（防止任何情況下的休眠鎖死）
        this.body.wakeUp();

        const maxSpeed = input.boost ? 50 : 30;
        const acceleration = input.boost ? 60 : 35;
        const turnSpeed = 2.8;
        const grip = 6.0;

        // 1. 取得車頭前進向量與右側向量
        this.forwardVec.set(0, 0, 1);
        this.body.vectorToWorldFrame(this.forwardVec, this.forwardVec);

        this._rightVec.set(1, 0, 0);
        this.body.vectorToWorldFrame(this._rightVec, this._rightVec);

        // 2. 計算目前前進與側向速度
        const currentSpeed = this.body.velocity.dot(this.forwardVec);
        const lateralSpeed = this.body.velocity.dot(this._rightVec);

        // 3. 消除側向滑移（改為直接修改速度分量，比 applyForce 更穩定不會被阻尼吃掉）
        const nextForwardSpeed = currentSpeed + (input.y * acceleration * (1 / 60));
        const clampedForwardSpeed = Math.max(-maxSpeed / 2, Math.min(maxSpeed, nextForwardSpeed));
        
        // 若無油門輸入，給予自然減速
        const finalForwardSpeed = input.y === 0 ? currentSpeed * 0.96 : clampedForwardSpeed;
        // 側向速度隨抓地力快速衰減
        const finalLateralSpeed = lateralSpeed * Math.max(0, 1 - grip * (1 / 60));

        // 4. 直接合成新的水平速度（保留原本的 Y 軸重力落下速度）
        const vy = this.body.velocity.y;
        this.body.velocity.set(
            this.forwardVec.x * finalForwardSpeed + this._rightVec.x * finalLateralSpeed,
            vy,
            this.forwardVec.z * finalForwardSpeed + this._rightVec.z * finalLateralSpeed
        );

        // 5. 轉向控制
        const speedFactor = Math.min(Math.abs(finalForwardSpeed) / 8, 1);
        if (Math.abs(finalForwardSpeed) > 0.3) {
            const turnDirection = finalForwardSpeed > 0 ? 1 : -1;
            this.body.angularVelocity.y = -input.x * turnSpeed * speedFactor * turnDirection;
        } else {
            this.body.angularVelocity.y = 0;
        }

        // 6. 同步視覺模型
        this.mesh.position.copy(this.body.position);
        this.mesh.quaternion.copy(this.body.quaternion);

        // 更新左上角即時除錯資訊
        if (this.debugEl) {
            this.debugEl.innerHTML = `Input: X=${input.x.toFixed(1)}, Y=${input.y.toFixed(1)} | Speed: ${finalForwardSpeed.toFixed(1)} | Pos: (${this.body.position.x.toFixed(1)}, ${this.body.position.z.toFixed(1)})`;
        }
        
        if (this.body.position.y < -10) {
            this.body.position.set(0, 5, 0);
            this.body.velocity.set(0, 0, 0);
            this.body.angularVelocity.set(0, 0, 0);
        }
    }
}
