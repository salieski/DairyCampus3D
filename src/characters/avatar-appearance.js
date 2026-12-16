export function createAvatarAppearance({ T, random, canvasTexture, logoMat } = {}) {
    function dress(parts) {
        queueMicrotask(() => {
            const avatar = parts.avatar;
            if (avatar.userData.characterRig) return;
            const armAt = x =>
                avatar.children.find(
                    child =>
                        child.isGroup &&
                        Math.abs(child.position.x - x) < 0.01 &&
                        Math.abs(child.position.y - 1.08) < 0.01
                );
            const leftArmGroup = armAt(0.35);
            const rightArmGroup = armAt(-0.35);
            if (!leftArmGroup || !rightArmGroup) return;
            const rig = CharacterRig.attach(
                avatar,
                {
                    leftArmGroup,
                    rightArmGroup,
                    leftLegGroup: parts.leftLeg,
                    rightLegGroup: parts.rightLeg,
                    torsoMesh: parts.torso
                },
                !!avatar.getObjectByName('mp-ponytail')
            );
            const animate = () => {
                if (!avatar.parent) {
                    rig.dispose();
                    return;
                }
                rig.update();
                requestAnimationFrame(animate);
            };
            requestAnimationFrame(animate);
        });

        const { torso, leftLeg, rightLeg, hat, blue, legs, nameSprite } = parts;
        blue.color.setHex(0x174b80).convertSRGBToLinear();
        blue.roughness = 0.92;
        legs.color.setHex(0x174b80).convertSRGBToLinear();
        legs.roughness = 0.94;
        hat.visible = false;

        const cloth = new T.MeshStandardMaterial({
            color: new T.Color(0x174b80).convertSRGBToLinear(),
            roughness: 0.92
        });
        const bootMat = new T.MeshStandardMaterial({ color: 0x222a2b, roughness: 0.82 });
        const faceTex = canvasTexture((c, w, h) => {
            c.fillStyle = '#174b80';
            c.fillRect(0, 0, w, h);
            for (let i = 0; i < 6500; i++) {
                c.fillStyle = 'rgba(255,255,255,.035)';
                c.fillRect(random() * w, random() * h, 1, 3);
            }
            c.fillStyle = '#112f51';
            c.beginPath();
            c.moveTo(195, 0);
            c.lineTo(256, 92);
            c.lineTo(317, 0);
            c.fill();
            c.fillStyle = '#326799';
            c.beginPath();
            c.moveTo(190, 0);
            c.lineTo(252, 88);
            c.lineTo(210, 115);
            c.lineTo(161, 15);
            c.fill();
            c.beginPath();
            c.moveTo(322, 0);
            c.lineTo(260, 88);
            c.lineTo(302, 115);
            c.lineTo(351, 15);
            c.fill();
            c.fillStyle = '#a1a8a1';
            c.fillRect(253, 92, 5, h - 92);
            c.strokeStyle = '#487296';
            c.lineWidth = 3;
            c.strokeRect(36, 163, 150, 128);
            c.strokeRect(326, 163, 150, 128);
            c.fillStyle = '#123e69';
            c.fillRect(36, 160, 150, 23);
            c.fillRect(326, 160, 150, 23);
            c.strokeRect(0, 405, w, 8);
            c.fillStyle = '#bdc8c7';
            c.fillRect(260, 99, 10, 22);
        });
        const front = new T.MeshStandardMaterial({ map: faceTex, roughness: 0.95 });
        torso.material = [cloth, cloth, cloth, cloth, front, cloth];

        const patch = new T.Mesh(new T.PlaneGeometry(0.18, 0.087), logoMat);
        patch.name = 'Dairy Campus chest patch';
        patch.position.set(-0.123, 0.13, 0.1315);
        torso.add(patch);

        for (const leg of [leftLeg, rightLeg]) {
            const boot = new T.Mesh(new T.BoxGeometry(0.225, 0.16, 0.31), bootMat);
            boot.position.set(0, -0.46, 0.033);
            leg.add(boot);
            const pocket = new T.Mesh(new T.BoxGeometry(0.15, 0.17, 0.012), cloth);
            pocket.position.set(0, -0.17, 0.125);
            leg.add(pocket);
        }

        const backTex = canvasTexture((c, w, h) => {
            c.fillStyle = '#174b80';
            c.fillRect(0, 0, w, h);
            c.strokeStyle = '#487296';
            c.lineWidth = 4;
            c.beginPath();
            c.moveTo(0, 100);
            c.lineTo(w, 100);
            c.stroke();
            c.fillStyle = '#dbe6e7';
            c.font = 'bold 35px sans-serif';
            c.textAlign = 'center';
            c.fillText('DAIRY CAMPUS', w / 2, 186);
        });
        torso.material[5] = new T.MeshStandardMaterial({ map: backTex, roughness: 0.95 });

        const hair = new T.Mesh(
            new T.BoxGeometry(0.335, 0.08, 0.335),
            new T.MeshStandardMaterial({ color: 0x604533, roughness: 1 })
        );
        hair.position.set(0, 1.43, 0);
        parts.avatar.add(hair);
        nameSprite.visible = false;
    }

    function setPonytail(avatar, enabled) {
        if (avatar.userData.characterRig) {
            avatar.userData.characterRig.setGirl(enabled);
            return;
        }
        let pony = avatar.getObjectByName('mp-ponytail');
        if (enabled) {
            if (pony) return;
            pony = new T.Group();
            pony.name = 'mp-ponytail';
            const hairMat = new T.MeshStandardMaterial({ color: 0x604533, roughness: 1 });
            const tail = new T.Mesh(new T.BoxGeometry(0.09, 0.34, 0.1), hairMat);
            tail.position.set(0, 1.22, -0.19);
            tail.rotation.x = 0.25;
            pony.add(tail);
            const tie = new T.Mesh(
                new T.BoxGeometry(0.1, 0.03, 0.11),
                new T.MeshStandardMaterial({ color: 0xec4899, roughness: 0.6 })
            );
            tie.position.set(0, 1.37, -0.17);
            pony.add(tie);
            avatar.add(pony);
        } else if (pony) {
            avatar.remove(pony);
        }
    }
    return {
        dress,
        setPonytail
    };
}
