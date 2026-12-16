import { THREE } from '../lib/three.js';
import { DairyCampus } from '../world/dairy-campus.js';
import { CharacterRig } from '../characters/character-rig.js';
import { SELECTABLE_STAFF, HERO } from '../data/staff-characters.js';

export function createPlayer({ scene } = {}) {
    let isGameMode = false;
    let avatarPosInitialized = false;
    const avatarPos = new THREE.Vector3(DairyCampus.layout.spawn.x, 0, DairyCampus.layout.spawn.z);
    const avatarVelocity = new THREE.Vector3(0, 0, 0);
    let isGrounded = true;
    let avatarWalkCycle = 0;
    let avatarIsWalking = false;
    let avatarIsSprinting = false;
    let activeGamepadIndex = null;
    let lastConnectedGamepadId = '';

    const touchInput = { moveX: 0, moveZ: 0, isJumping: false, isSprinting: false };

    function createRobloxFaceTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFD800';
        ctx.fillRect(0, 0, 256, 256);

        function drawEye(x, y) {
            ctx.fillStyle = '#111827';
            ctx.beginPath();
            ctx.ellipse(x, y, 14, 22, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(x - 4, y - 7, 5, 0, Math.PI * 2);
            ctx.fill();
        }
        drawEye(80, 105);
        drawEye(176, 105);

        ctx.lineWidth = 11;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#111827';
        ctx.beginPath();
        ctx.arc(128, 128, 54, 0.22 * Math.PI, 0.78 * Math.PI, false);
        ctx.stroke();

        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
    }

    function drawNameTagLabel(ctx, w, h, name) {
        ctx.clearRect(0, 0, w, h);
        ctx.font = 'bold 34px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.strokeText(name, w / 2, h / 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(name, w / 2, h / 2);
    }

    function createRobloxTorsoTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#0284c7';
        ctx.fillRect(0, 0, 256, 256);

        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(88, 0);
        ctx.lineTo(128, 54);
        ctx.lineTo(168, 0);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(102, 12);
        ctx.lineTo(154, 12);
        ctx.moveTo(112, 28);
        ctx.lineTo(144, 28);
        ctx.stroke();

        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(42, 0, 36, 256);
        ctx.fillRect(178, 0, 36, 256);

        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(38, 68, 44, 22);
        ctx.fillRect(174, 68, 44, 22);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(46, 73, 28, 12);
        ctx.fillRect(182, 73, 28, 12);

        ctx.fillStyle = '#0369a1';
        if (ctx.roundRect) ctx.roundRect(88, 110, 80, 75, 8);
        else ctx.fillRect(88, 110, 80, 75);
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(114, 122);
        ctx.lineTo(104, 94);
        ctx.moveTo(128, 120);
        ctx.lineTo(128, 88);
        ctx.moveTo(142, 122);
        ctx.lineTo(152, 94);
        ctx.stroke();

        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
    }

    const robloxAvatar = new THREE.Group();
    robloxAvatar.name = 'robloxAvatar';

    const matYellow = new THREE.MeshStandardMaterial({ color: 0xffd800, roughness: 0.5 });
    const matBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.6 });
    const matGreenLegs = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });

    const torsoGeo = new THREE.BoxGeometry(0.48, 0.58, 0.26);
    const matTorsoFront = new THREE.MeshStandardMaterial({ map: createRobloxTorsoTexture(), roughness: 0.6 });
    const torsoMesh = new THREE.Mesh(torsoGeo, [matBlue, matBlue, matBlue, matBlue, matTorsoFront, matBlue]);
    torsoMesh.position.y = 0.83;
    robloxAvatar.add(torsoMesh);

    const headGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    const matFace = new THREE.MeshStandardMaterial({ map: createRobloxFaceTexture(), roughness: 0.5 });
    const headMesh = new THREE.Mesh(headGeo, [matYellow, matYellow, matYellow, matYellow, matFace, matYellow]);
    headMesh.position.y = 1.28;
    robloxAvatar.add(headMesh);

    const neckGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.07, 16);
    const neckMesh = new THREE.Mesh(neckGeo, matYellow);
    neckMesh.position.y = 1.13;
    robloxAvatar.add(neckMesh);

    const hatGroup = new THREE.Group();
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.9 });
    const brimGeo = new THREE.CylinderGeometry(0.3, 0.32, 0.03, 24);
    const brim = new THREE.Mesh(brimGeo, hatMat);
    brim.position.y = 1.45;
    hatGroup.add(brim);

    const crownGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.14, 24);
    const crown = new THREE.Mesh(crownGeo, hatMat);
    crown.position.y = 1.53;
    hatGroup.add(crown);

    const bandMat = new THREE.MeshStandardMaterial({ color: 0xdc2626 });
    const bandGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.035, 24);
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = 1.48;
    hatGroup.add(band);
    robloxAvatar.add(hatGroup);

    const armGeo = new THREE.BoxGeometry(0.2, 0.44, 0.2);
    const handGeo = new THREE.BoxGeometry(0.19, 0.14, 0.19);

    const leftArmGroup = new THREE.Group();
    leftArmGroup.position.set(0.35, 1.08, 0);
    const leftArmMesh = new THREE.Mesh(armGeo, matBlue);
    leftArmMesh.position.y = -0.22;
    leftArmGroup.add(leftArmMesh);
    const leftHand = new THREE.Mesh(handGeo, matYellow);
    leftHand.position.y = -0.47;
    leftArmGroup.add(leftHand);
    robloxAvatar.add(leftArmGroup);

    const rightArmGroup = new THREE.Group();
    rightArmGroup.position.set(-0.35, 1.08, 0);
    const rightArmMesh = new THREE.Mesh(armGeo, matBlue);
    rightArmMesh.position.y = -0.22;
    rightArmGroup.add(rightArmMesh);
    const rightHand = new THREE.Mesh(handGeo, matYellow);
    rightHand.position.y = -0.47;
    rightArmGroup.add(rightHand);
    robloxAvatar.add(rightArmGroup);

    const legGeo = new THREE.BoxGeometry(0.22, 0.54, 0.24);

    const leftLegGroup = new THREE.Group();
    leftLegGroup.position.set(0.12, 0.54, 0);
    const leftLegMesh = new THREE.Mesh(legGeo, matGreenLegs);
    leftLegMesh.position.y = -0.27;
    leftLegGroup.add(leftLegMesh);
    robloxAvatar.add(leftLegGroup);

    const rightLegGroup = new THREE.Group();
    rightLegGroup.position.set(-0.12, 0.54, 0);
    const rightLegMesh = new THREE.Mesh(legGeo, matGreenLegs);
    rightLegMesh.position.y = -0.27;
    rightLegGroup.add(rightLegMesh);
    robloxAvatar.add(rightLegGroup);

    const nameCanvas = document.createElement('canvas');
    nameCanvas.width = 256;
    nameCanvas.height = 64;
    const nctx = nameCanvas.getContext('2d');
    drawNameTagLabel(
        nctx,
        nameCanvas.width,
        nameCanvas.height,
        sessionStorage.getItem('dc_player_name') || 'Boer Roblox'
    );
    const nameTexture = new THREE.CanvasTexture(nameCanvas);
    const nameMat = new THREE.SpriteMaterial({ map: nameTexture, transparent: true });
    const nameSprite = new THREE.Sprite(nameMat);
    nameSprite.position.set(0, 1.82, 0);
    nameSprite.scale.set(1.4, 0.35, 1.0);
    robloxAvatar.add(nameSprite);

    const shadowGeo = new THREE.CircleGeometry(0.38, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32 });
    const avatarShadow = new THREE.Mesh(shadowGeo, shadowMat);
    avatarShadow.position.y = 0.01;
    scene.add(avatarShadow);

    robloxAvatar.visible = false;
    avatarShadow.visible = false;
    scene.add(robloxAvatar);
    DairyCampus.dress({
        avatar: robloxAvatar,
        torso: torsoMesh,
        leftLeg: leftLegGroup,
        rightLeg: rightLegGroup,
        hat: hatGroup,
        blue: matBlue,
        legs: matGreenLegs,
        nameSprite
    });
    nameSprite.visible = true;
    const localCharacterRig = CharacterRig.attach(
        robloxAvatar,
        { leftArmGroup, rightArmGroup, leftLegGroup, rightLegGroup, torsoMesh },
        sessionStorage.getItem('dc_player_gender') === 'girl'
    );
    // Normal play always starts with Tony. Keep the explicit staff preview.
    const playerParams = new URLSearchParams(location.search);
    const storedId = sessionStorage.getItem('dc_staff_id');
    const staffMode = playerParams.get('player') === 'staff';
    const startAs = staffMode
        ? SELECTABLE_STAFF.find(p => p.id === storedId) || SELECTABLE_STAFF[0]
        : HERO;
    let localStaffId = startAs.id;
    if (staffMode) localCharacterRig.setStaff(startAs);
    else localCharacterRig.setHero(startAs);
    return {
        get isGameMode() {
            return isGameMode;
        },
        set isGameMode(value) {
            isGameMode = value;
        },
        get avatarPosInitialized() {
            return avatarPosInitialized;
        },
        set avatarPosInitialized(value) {
            avatarPosInitialized = value;
        },
        avatarPos,
        avatarVelocity,
        get isGrounded() {
            return isGrounded;
        },
        set isGrounded(value) {
            isGrounded = value;
        },
        get avatarWalkCycle() {
            return avatarWalkCycle;
        },
        set avatarWalkCycle(value) {
            avatarWalkCycle = value;
        },
        get avatarIsWalking() {
            return avatarIsWalking;
        },
        set avatarIsWalking(value) {
            avatarIsWalking = value;
        },
        get avatarIsSprinting() {
            return avatarIsSprinting;
        },
        set avatarIsSprinting(value) {
            avatarIsSprinting = value;
        },
        get activeGamepadIndex() {
            return activeGamepadIndex;
        },
        set activeGamepadIndex(value) {
            activeGamepadIndex = value;
        },
        get lastConnectedGamepadId() {
            return lastConnectedGamepadId;
        },
        set lastConnectedGamepadId(value) {
            lastConnectedGamepadId = value;
        },
        touchInput,
        createRobloxFaceTexture,
        drawNameTagLabel,
        robloxAvatar,
        torsoMesh,
        leftArmGroup,
        rightArmGroup,
        leftLegGroup,
        rightLegGroup,
        nameCanvas,
        nctx,
        nameTexture,
        nameSprite,
        avatarShadow,
        localCharacterRig,
        get localStaffId() {
            return localStaffId;
        },
        set localStaffId(value) {
            localStaffId = value;
        }
    };
}
