import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class Player {
    constructor(scene, world, playerMaterial) {
        this.scene = scene;
        this.world = world;
        this.material = playerMaterial;
        
        this.forwardVec = new CANNON.Vec3(0, 0, 1);
        this._rightVec = new CANNON.Vec3(1, 0, 0);
        
        this._createVisualModel();
        this._createPhysicsBody();

        this.currentSpeed = 0;
        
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
        this.currentSpeed = finalForwardSpeed;
        const finalLateralSpeed = lateralSpeed * Math.max(0, 1 - grip * (1 / 60));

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
