import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class Player {
    constructor(scene, world, playerMaterial) {
        this.scene = scene;
        this.world = world;
        this.material = playerMaterial;
        this.currentSpeed = 0;
        
        this.forwardVec = new CANNON.Vec3(0, 0, 1);
        this._rightVec = new CANNON.Vec3(1, 0, 0);
        
        this._createVisualModel();
        this._createHeadlights();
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

        // 車頭燈燈罩與紅色煞車尾燈
        const lampGeo = new THREE.BoxGeometry(0.35, 0.2, 0.1);
        this.frontLampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        this.rearLampMat = new THREE.MeshBasicMaterial({ color: 0x880000 });

        [-0.65, 0.65].forEach(x => {
            const fl = new THREE.Mesh(lampGeo, this.frontLampMat);
            fl.position.set(x, 0.65, 2.26);
            this.mesh.add(fl);

            const rl = new THREE.Mesh(lampGeo, this.rearLampMat);
            rl.position.set(x, 0.65, -2.26);
            this.mesh.add(rl);
        });

        this.scene.add(this.mesh);
    }

    // 建立真實照射路面的跑車頭燈
    _createHeadlights() {
        this.headlight = new THREE.SpotLight(0xfff5cc, 0, 55, Math.PI / 4, 0.4, 1);
        this.headlight.position.set(0, 1.0, 2.2);
        this.headlightTarget = new THREE.Object3D();
        this.headlightTarget.position.set(0, 0.2, 20);

        this.mesh.add(this.headlight);
        this.mesh.add(this.headlightTarget);
        this.headlight.target = this.headlightTarget;
    }

    setHeadlightsOn(isOn) {
        this.headlight.intensity = isOn ? 4.5 : 0;
        this.frontLampMat.color.setHex(isOn ? 0xffffcc : 0xaaaaaa);
    }

    _createPhysicsBody() {
        const shape = new CANNON.Box(new CANNON.Vec3(1, 0.6, 2.25));
        this.body = new CANNON.Body({
            mass: 150,
            shape: shape,
            material: this.material,
            position: new CANNON.Vec3(0, 1.5, 0),
            linearDamping: 0.2,
            allowSleep: false
        });
        this.body.angularFactor.set(0, 1, 0);
    }

    update(input) {
        this.body.wakeUp();

        const maxSpeed = input.boost ? 48 : 28;
        const acceleration = input.boost ? 55 : 32;
        const turnSpeed = 2.8;
        const grip = 6.0;

        this.forwardVec.set(0, 0, 1);
        this.body.vectorToWorldFrame(this.forwardVec, this.forwardVec);

        this._rightVec.set(1, 0, 0);
        this.body.vectorToWorldFrame(this._rightVec, this._rightVec);

        const currentSpeed = this.body.velocity.dot(this.forwardVec);
        const lateralSpeed = this.body.velocity.dot(this._rightVec);

        const nextForwardSpeed = currentSpeed + (input.y * acceleration * (1 / 60));
        const clampedForwardSpeed = Math.max(-maxSpeed / 2, Math.min(maxSpeed, nextForwardSpeed));
        
        const finalForwardSpeed = input.y === 0 ? currentSpeed * 0.96 : clampedForwardSpeed;
        const finalLateralSpeed = lateralSpeed * Math.max(0, 1 - grip * (1 / 60));
        this.currentSpeed = finalForwardSpeed;

        // 倒車或減速時亮起紅色煞車尾燈
        this.rearLampMat.color.setHex(input.y < 0 ? 0xff1111 : 0x660000);

        const vy = this.body.velocity.y;
        this.body.velocity.set(
            this.forwardVec.x * finalForwardSpeed + this._rightVec.x * finalLateralSpeed,
            vy,
            this.forwardVec.z * finalForwardSpeed + this._rightVec.z * finalLateralSpeed
        );

        const speedFactor = Math.min(Math.abs(finalForwardSpeed) / 8, 1);
        if (Math.abs(finalForwardSpeed) > 0.3) {
            const turnDirection = finalForwardSpeed > 0 ? 1 : -1;
            this.body.angularVelocity.y = -input.x * turnSpeed * speedFactor * turnDirection;
        } else {
            this.body.angularVelocity.y = 0;
        }

        this.mesh.position.copy(this.body.position);
        this.mesh.quaternion.copy(this.body.quaternion);
        
        if (this.body.position.y < -10) {
            this.body.position.set(0, 5, 0);
            this.body.velocity.set(0, 0, 0);
            this.body.angularVelocity.set(0, 0, 0);
        }
    }
}
