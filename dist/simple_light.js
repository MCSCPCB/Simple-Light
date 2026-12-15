// Simple Light 0.1.0
/*!
The MIT License

Copyright © 2010-2021 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

MIT License

Copyright (c) 2023 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(() => {
  // src/model.js
  var copy = (value) => JSON.parse(JSON.stringify(value));
  var MAX_SAMPLES = 8;
  var defaults = { color: "#fff7e5", brightness: 1, radius: 1, height: 2.3 };
  var roles = { point: "点光源", line: "线形光源" };
  var count = (light) => light.type === "line" ? light.samples : 1;
  var positions = (light) => light.type === "line" ? ["a", "b"] : ["a"];
  var enabled = (lights) => lights.filter((l) => l.enabled);
  var total = (lights) => enabled(lights).reduce((n, l) => n + count(l), 0);
  var round = (n) => +n.toFixed(5);
  var fresh = () => ({ version: 1, lights: [], ground: 0 });
  var valid = (data) => data?.version === 1 && Array.isArray(data.lights);
  var descriptiveName = (type, lights) => {
    let n = 1;
    while (lights.some((l) => l.name === `${roles[type]} ${n}`)) n++;
    return `${roles[type]} ${n}`;
  };
  function createLight(type, lights, bone) {
    const [x, y, z] = bone.origin;
    const a = [x, y, z], b = [x, y, z + 16];
    const cubes = (bone.children ?? []).filter((c) => c.type === "cube" && c.export !== false);
    if (cubes.length) {
      const low = a.map((_, i) => Math.min(...cubes.flatMap((c) => [c.from[i], c.to[i]])));
      const high = a.map((_, i) => Math.max(...cubes.flatMap((c) => [c.from[i], c.to[i]])));
      const size2 = high.map((v, i) => v - low[i]), axis = size2.indexOf(Math.max(...size2));
      for (let i = 0; i < 3; i++) a[i] = b[i] = round((low[i] + high[i]) / 2);
      if (type === "line") {
        a[axis] = low[axis];
        b[axis] = high[axis];
        if (a[axis] === b[axis]) b[axis] += 16;
      }
    }
    return {
      name: descriptiveName(type, lights),
      type,
      enabled: true,
      bone: bone.uuid,
      a,
      b,
      samples: 2,
      ...defaults
    };
  }
  function validate(lights, groups) {
    if (!enabled(lights).length) throw Error("至少启用一个光源。");
    const samples = total(lights);
    if (samples > MAX_SAMPLES) throw Error(`已启用的光源共有 ${samples} 个采样点，最多 ${MAX_SAMPLES} 个。`);
    for (const l of enabled(lights)) {
      const bad = (msg) => {
        throw Error(`“${l.name}”${msg}。`);
      };
      const group = groups.find((g) => g.uuid === l.bone);
      if (!group) bad("绑定的骨骼不存在");
      if (!["point", "line"].includes(l.type)) bad("的光源类型无效");
      if (l.type === "line" && (!Number.isInteger(l.samples) || l.samples < 2 || l.samples > MAX_SAMPLES)) bad("的采样点数量无效");
      for (const k of positions(l)) {
        if (!Array.isArray(l[k]) || l[k].length !== 3 || !l[k].every(Number.isFinite)) bad("的位置无效");
      }
      if (l.type === "line" && l.a.every((v, i) => Math.abs(v - l.b[i]) < 1e-5)) bad("的起点和终点重合");
      if (!/^#[0-9a-f]{6}$/i.test(l.color)) bad("的颜色无效");
      for (const [key, name, min, max, unit] of [["radius", "半径", 0.25, 1, " 格"], ["brightness", "亮度", 0, 2, ""], ["height", "最大高度", 0.1, 5, " 格"]]) {
        if (!Number.isFinite(l[key]) || l[key] < min || l[key] > max) bad(`的${name}范围为 ${min} 至 ${max}${unit}`);
      }
    }
  }

  // src/vendor/transform-controls.js
  var {
    BoxGeometry,
    BufferGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Euler,
    Float32BufferAttribute,
    Line,
    LineBasicMaterial,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    OctahedronGeometry,
    PlaneGeometry,
    Quaternion,
    Raycaster,
    SphereGeometry,
    TorusGeometry,
    Vector3
  } = globalThis.THREE;
  var _raycaster = new Raycaster();
  var _tempVector = new Vector3();
  var _tempVector2 = new Vector3();
  var _tempQuaternion = new Quaternion();
  var _unit = {
    X: new Vector3(1, 0, 0),
    Y: new Vector3(0, 1, 0),
    Z: new Vector3(0, 0, 1)
  };
  var _changeEvent = { type: "change" };
  var _mouseDownEvent = { type: "mouseDown" };
  var _mouseUpEvent = { type: "mouseUp", mode: null };
  var _objectChangeEvent = { type: "objectChange" };
  var TransformControls = class extends Object3D {
    constructor(camera, domElement) {
      super();
      if (domElement === void 0) {
        console.warn('THREE.TransformControls: The second parameter "domElement" is now mandatory.');
        domElement = document;
      }
      this.visible = false;
      this.domElement = domElement;
      const _gizmo = new TransformControlsGizmo();
      this._gizmo = _gizmo;
      this.add(_gizmo);
      const _plane = new TransformControlsPlane();
      this._plane = _plane;
      this.add(_plane);
      const scope = this;
      function defineProperty(propName, defaultValue) {
        let propValue = defaultValue;
        Object.defineProperty(scope, propName, {
          get: function() {
            return propValue !== void 0 ? propValue : defaultValue;
          },
          set: function(value) {
            if (propValue !== value) {
              propValue = value;
              _plane[propName] = value;
              _gizmo[propName] = value;
              scope.dispatchEvent({ type: propName + "-changed", value });
              scope.dispatchEvent(_changeEvent);
            }
          }
        });
        scope[propName] = defaultValue;
        _plane[propName] = defaultValue;
        _gizmo[propName] = defaultValue;
      }
      defineProperty("camera", camera);
      defineProperty("object", void 0);
      defineProperty("enabled", true);
      defineProperty("axis", null);
      defineProperty("mode", "translate");
      defineProperty("translationSnap", null);
      defineProperty("rotationSnap", null);
      defineProperty("scaleSnap", null);
      defineProperty("space", "world");
      defineProperty("size", 1);
      defineProperty("dragging", false);
      defineProperty("showX", true);
      defineProperty("showY", true);
      defineProperty("showZ", true);
      const worldPosition = new Vector3();
      const worldPositionStart = new Vector3();
      const worldQuaternion = new Quaternion();
      const worldQuaternionStart = new Quaternion();
      const cameraPosition = new Vector3();
      const cameraQuaternion = new Quaternion();
      const pointStart = new Vector3();
      const pointEnd = new Vector3();
      const rotationAxis = new Vector3();
      const rotationAngle = 0;
      const eye = new Vector3();
      defineProperty("worldPosition", worldPosition);
      defineProperty("worldPositionStart", worldPositionStart);
      defineProperty("worldQuaternion", worldQuaternion);
      defineProperty("worldQuaternionStart", worldQuaternionStart);
      defineProperty("cameraPosition", cameraPosition);
      defineProperty("cameraQuaternion", cameraQuaternion);
      defineProperty("pointStart", pointStart);
      defineProperty("pointEnd", pointEnd);
      defineProperty("rotationAxis", rotationAxis);
      defineProperty("rotationAngle", rotationAngle);
      defineProperty("eye", eye);
      this._offset = new Vector3();
      this._startNorm = new Vector3();
      this._endNorm = new Vector3();
      this._cameraScale = new Vector3();
      this._parentPosition = new Vector3();
      this._parentQuaternion = new Quaternion();
      this._parentQuaternionInv = new Quaternion();
      this._parentScale = new Vector3();
      this._worldScaleStart = new Vector3();
      this._worldQuaternionInv = new Quaternion();
      this._worldScale = new Vector3();
      this._positionStart = new Vector3();
      this._quaternionStart = new Quaternion();
      this._scaleStart = new Vector3();
      this._getPointer = getPointer.bind(this);
      this._onPointerDown = onPointerDown.bind(this);
      this._onPointerHover = onPointerHover.bind(this);
      this._onPointerMove = onPointerMove.bind(this);
      this._onPointerUp = onPointerUp.bind(this);
      this.domElement.addEventListener("pointerdown", this._onPointerDown);
      this.domElement.addEventListener("pointermove", this._onPointerHover);
      this.domElement.ownerDocument.addEventListener("pointerup", this._onPointerUp);
    }
    // updateMatrixWorld  updates key transformation variables
    updateMatrixWorld() {
      if (this.object !== void 0) {
        this.object.updateMatrixWorld();
        if (this.object.parent === null) {
          console.error("TransformControls: The attached 3D object must be a part of the scene graph.");
        } else {
          this.object.parent.matrixWorld.decompose(this._parentPosition, this._parentQuaternion, this._parentScale);
        }
        this.object.matrixWorld.decompose(this.worldPosition, this.worldQuaternion, this._worldScale);
        this._parentQuaternionInv.copy(this._parentQuaternion).invert();
        this._worldQuaternionInv.copy(this.worldQuaternion).invert();
      }
      this.camera.updateMatrixWorld();
      this.camera.matrixWorld.decompose(this.cameraPosition, this.cameraQuaternion, this._cameraScale);
      this.eye.copy(this.cameraPosition).sub(this.worldPosition).normalize();
      super.updateMatrixWorld(this);
    }
    pointerHover(pointer) {
      if (this.object === void 0 || this.dragging === true) return;
      _raycaster.setFromCamera(pointer, this.camera);
      const intersect = intersectObjectWithRay(this._gizmo.picker[this.mode], _raycaster);
      if (intersect) {
        this.axis = intersect.object.name;
      } else {
        this.axis = null;
      }
    }
    pointerDown(pointer) {
      if (this.object === void 0 || this.dragging === true || pointer.button !== 0) return;
      if (this.axis !== null) {
        _raycaster.setFromCamera(pointer, this.camera);
        const planeIntersect = intersectObjectWithRay(this._plane, _raycaster, true);
        if (planeIntersect) {
          let space = this.space;
          if (this.mode === "scale") {
            space = "local";
          } else if (this.axis === "E" || this.axis === "XYZE" || this.axis === "XYZ") {
            space = "world";
          }
          if (space === "local" && this.mode === "rotate") {
            const snap = this.rotationSnap;
            if (this.axis === "X" && snap) this.object.rotation.x = Math.round(this.object.rotation.x / snap) * snap;
            if (this.axis === "Y" && snap) this.object.rotation.y = Math.round(this.object.rotation.y / snap) * snap;
            if (this.axis === "Z" && snap) this.object.rotation.z = Math.round(this.object.rotation.z / snap) * snap;
          }
          this.object.updateMatrixWorld();
          this.object.parent.updateMatrixWorld();
          this._positionStart.copy(this.object.position);
          this._quaternionStart.copy(this.object.quaternion);
          this._scaleStart.copy(this.object.scale);
          this.object.matrixWorld.decompose(this.worldPositionStart, this.worldQuaternionStart, this._worldScaleStart);
          this.pointStart.copy(planeIntersect.point).sub(this.worldPositionStart);
        }
        this.dragging = true;
        _mouseDownEvent.mode = this.mode;
        this.dispatchEvent(_mouseDownEvent);
      }
    }
    pointerMove(pointer) {
      const axis = this.axis;
      const mode = this.mode;
      const object = this.object;
      let space = this.space;
      if (mode === "scale") {
        space = "local";
      } else if (axis === "E" || axis === "XYZE" || axis === "XYZ") {
        space = "world";
      }
      if (object === void 0 || axis === null || this.dragging === false || pointer.button !== -1) return;
      _raycaster.setFromCamera(pointer, this.camera);
      const planeIntersect = intersectObjectWithRay(this._plane, _raycaster, true);
      if (!planeIntersect) return;
      this.pointEnd.copy(planeIntersect.point).sub(this.worldPositionStart);
      if (mode === "translate") {
        this._offset.copy(this.pointEnd).sub(this.pointStart);
        if (space === "local" && axis !== "XYZ") {
          this._offset.applyQuaternion(this._worldQuaternionInv);
        }
        if (axis.indexOf("X") === -1) this._offset.x = 0;
        if (axis.indexOf("Y") === -1) this._offset.y = 0;
        if (axis.indexOf("Z") === -1) this._offset.z = 0;
        if (space === "local" && axis !== "XYZ") {
          this._offset.applyQuaternion(this._quaternionStart).divide(this._parentScale);
        } else {
          this._offset.applyQuaternion(this._parentQuaternionInv).divide(this._parentScale);
        }
        object.position.copy(this._offset).add(this._positionStart);
        if (this.translationSnap) {
          if (space === "local") {
            object.position.applyQuaternion(_tempQuaternion.copy(this._quaternionStart).invert());
            if (axis.search("X") !== -1) {
              object.position.x = Math.round(object.position.x / this.translationSnap) * this.translationSnap;
            }
            if (axis.search("Y") !== -1) {
              object.position.y = Math.round(object.position.y / this.translationSnap) * this.translationSnap;
            }
            if (axis.search("Z") !== -1) {
              object.position.z = Math.round(object.position.z / this.translationSnap) * this.translationSnap;
            }
            object.position.applyQuaternion(this._quaternionStart);
          }
          if (space === "world") {
            if (object.parent) {
              object.position.add(_tempVector.setFromMatrixPosition(object.parent.matrixWorld));
            }
            if (axis.search("X") !== -1) {
              object.position.x = Math.round(object.position.x / this.translationSnap) * this.translationSnap;
            }
            if (axis.search("Y") !== -1) {
              object.position.y = Math.round(object.position.y / this.translationSnap) * this.translationSnap;
            }
            if (axis.search("Z") !== -1) {
              object.position.z = Math.round(object.position.z / this.translationSnap) * this.translationSnap;
            }
            if (object.parent) {
              object.position.sub(_tempVector.setFromMatrixPosition(object.parent.matrixWorld));
            }
          }
        }
      } else if (mode === "scale") {
        if (axis.search("XYZ") !== -1) {
          let d = this.pointEnd.length() / this.pointStart.length();
          if (this.pointEnd.dot(this.pointStart) < 0) d *= -1;
          _tempVector2.set(d, d, d);
        } else {
          _tempVector.copy(this.pointStart);
          _tempVector2.copy(this.pointEnd);
          _tempVector.applyQuaternion(this._worldQuaternionInv);
          _tempVector2.applyQuaternion(this._worldQuaternionInv);
          _tempVector2.divide(_tempVector);
          if (axis.search("X") === -1) {
            _tempVector2.x = 1;
          }
          if (axis.search("Y") === -1) {
            _tempVector2.y = 1;
          }
          if (axis.search("Z") === -1) {
            _tempVector2.z = 1;
          }
        }
        object.scale.copy(this._scaleStart).multiply(_tempVector2);
        if (this.scaleSnap) {
          if (axis.search("X") !== -1) {
            object.scale.x = Math.round(object.scale.x / this.scaleSnap) * this.scaleSnap || this.scaleSnap;
          }
          if (axis.search("Y") !== -1) {
            object.scale.y = Math.round(object.scale.y / this.scaleSnap) * this.scaleSnap || this.scaleSnap;
          }
          if (axis.search("Z") !== -1) {
            object.scale.z = Math.round(object.scale.z / this.scaleSnap) * this.scaleSnap || this.scaleSnap;
          }
        }
      } else if (mode === "rotate") {
        this._offset.copy(this.pointEnd).sub(this.pointStart);
        const ROTATION_SPEED = 20 / this.worldPosition.distanceTo(_tempVector.setFromMatrixPosition(this.camera.matrixWorld));
        if (axis === "E") {
          this.rotationAxis.copy(this.eye);
          this.rotationAngle = this.pointEnd.angleTo(this.pointStart);
          this._startNorm.copy(this.pointStart).normalize();
          this._endNorm.copy(this.pointEnd).normalize();
          this.rotationAngle *= this._endNorm.cross(this._startNorm).dot(this.eye) < 0 ? 1 : -1;
        } else if (axis === "XYZE") {
          this.rotationAxis.copy(this._offset).cross(this.eye).normalize();
          this.rotationAngle = this._offset.dot(_tempVector.copy(this.rotationAxis).cross(this.eye)) * ROTATION_SPEED;
        } else if (axis === "X" || axis === "Y" || axis === "Z") {
          this.rotationAxis.copy(_unit[axis]);
          _tempVector.copy(_unit[axis]);
          if (space === "local") {
            _tempVector.applyQuaternion(this.worldQuaternion);
          }
          this.rotationAngle = this._offset.dot(_tempVector.cross(this.eye).normalize()) * ROTATION_SPEED;
        }
        if (this.rotationSnap) this.rotationAngle = Math.round(this.rotationAngle / this.rotationSnap) * this.rotationSnap;
        if (space === "local" && axis !== "E" && axis !== "XYZE") {
          object.quaternion.copy(this._quaternionStart);
          object.quaternion.multiply(_tempQuaternion.setFromAxisAngle(this.rotationAxis, this.rotationAngle)).normalize();
        } else {
          this.rotationAxis.applyQuaternion(this._parentQuaternionInv);
          object.quaternion.copy(_tempQuaternion.setFromAxisAngle(this.rotationAxis, this.rotationAngle));
          object.quaternion.multiply(this._quaternionStart).normalize();
        }
      }
      this.dispatchEvent(_changeEvent);
      this.dispatchEvent(_objectChangeEvent);
    }
    pointerUp(pointer) {
      if (pointer.button !== 0) return;
      if (this.dragging && this.axis !== null) {
        _mouseUpEvent.mode = this.mode;
        this.dispatchEvent(_mouseUpEvent);
      }
      this.dragging = false;
      this.axis = null;
    }
    dispose() {
      this.domElement.removeEventListener("pointerdown", this._onPointerDown);
      this.domElement.removeEventListener("pointermove", this._onPointerHover);
      this.domElement.ownerDocument.removeEventListener("pointermove", this._onPointerMove);
      this.domElement.ownerDocument.removeEventListener("pointerup", this._onPointerUp);
      this.traverse(function(child) {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
    }
    // Set current object
    attach(object) {
      this.object = object;
      this.visible = true;
      return this;
    }
    // Detatch from object
    detach() {
      this.object = void 0;
      this.visible = false;
      this.axis = null;
      return this;
    }
    // TODO: deprecate
    getMode() {
      return this.mode;
    }
    setMode(mode) {
      this.mode = mode;
    }
    setTranslationSnap(translationSnap) {
      this.translationSnap = translationSnap;
    }
    setRotationSnap(rotationSnap) {
      this.rotationSnap = rotationSnap;
    }
    setScaleSnap(scaleSnap) {
      this.scaleSnap = scaleSnap;
    }
    setSize(size2) {
      this.size = size2;
    }
    setSpace(space) {
      this.space = space;
    }
    update() {
      console.warn("THREE.TransformControls: update function has no more functionality and therefore has been deprecated.");
    }
  };
  TransformControls.prototype.isTransformControls = true;
  function getPointer(event) {
    if (this.domElement.ownerDocument.pointerLockElement) {
      return {
        x: 0,
        y: 0,
        button: event.button
      };
    } else {
      const pointer = event.changedTouches ? event.changedTouches[0] : event;
      const rect = this.domElement.getBoundingClientRect();
      return {
        x: (pointer.clientX - rect.left) / rect.width * 2 - 1,
        y: -(pointer.clientY - rect.top) / rect.height * 2 + 1,
        button: event.button
      };
    }
  }
  function onPointerHover(event) {
    if (!this.enabled) return;
    switch (event.pointerType) {
      case "mouse":
      case "pen":
        this.pointerHover(this._getPointer(event));
        break;
    }
  }
  function onPointerDown(event) {
    if (!this.enabled) return;
    this.domElement.style.touchAction = "none";
    this.domElement.ownerDocument.addEventListener("pointermove", this._onPointerMove);
    this.pointerHover(this._getPointer(event));
    this.pointerDown(this._getPointer(event));
  }
  function onPointerMove(event) {
    if (!this.enabled) return;
    this.pointerMove(this._getPointer(event));
  }
  function onPointerUp(event) {
    if (!this.enabled) return;
    this.domElement.style.touchAction = "";
    this.domElement.ownerDocument.removeEventListener("pointermove", this._onPointerMove);
    this.pointerUp(this._getPointer(event));
  }
  function intersectObjectWithRay(object, raycaster, includeInvisible) {
    const allIntersections = raycaster.intersectObject(object, true);
    for (let i = 0; i < allIntersections.length; i++) {
      if (allIntersections[i].object.visible || includeInvisible) {
        return allIntersections[i];
      }
    }
    return false;
  }
  var _tempEuler = new Euler();
  var _alignVector = new Vector3(0, 1, 0);
  var _zeroVector = new Vector3(0, 0, 0);
  var _lookAtMatrix = new Matrix4();
  var _tempQuaternion2 = new Quaternion();
  var _identityQuaternion = new Quaternion();
  var _dirVector = new Vector3();
  var _tempMatrix = new Matrix4();
  var _unitX = new Vector3(1, 0, 0);
  var _unitY = new Vector3(0, 1, 0);
  var _unitZ = new Vector3(0, 0, 1);
  var _v1 = new Vector3();
  var _v2 = new Vector3();
  var _v3 = new Vector3();
  var TransformControlsGizmo = class extends Object3D {
    constructor() {
      super();
      this.type = "TransformControlsGizmo";
      const gizmoMaterial = new MeshBasicMaterial({
        depthTest: false,
        depthWrite: false,
        transparent: true,
        side: DoubleSide,
        fog: false,
        toneMapped: false
      });
      const gizmoLineMaterial = new LineBasicMaterial({
        depthTest: false,
        depthWrite: false,
        transparent: true,
        linewidth: 1,
        fog: false,
        toneMapped: false
      });
      const matInvisible = gizmoMaterial.clone();
      matInvisible.opacity = 0.15;
      const matHelper = gizmoMaterial.clone();
      matHelper.opacity = 0.33;
      const matRed = gizmoMaterial.clone();
      matRed.color.set(16711680);
      const matGreen = gizmoMaterial.clone();
      matGreen.color.set(65280);
      const matBlue = gizmoMaterial.clone();
      matBlue.color.set(255);
      const matWhiteTransparent = gizmoMaterial.clone();
      matWhiteTransparent.opacity = 0.25;
      const matYellowTransparent = matWhiteTransparent.clone();
      matYellowTransparent.color.set(16776960);
      const matCyanTransparent = matWhiteTransparent.clone();
      matCyanTransparent.color.set(65535);
      const matMagentaTransparent = matWhiteTransparent.clone();
      matMagentaTransparent.color.set(16711935);
      const matYellow = gizmoMaterial.clone();
      matYellow.color.set(16776960);
      const matLineRed = gizmoLineMaterial.clone();
      matLineRed.color.set(16711680);
      const matLineGreen = gizmoLineMaterial.clone();
      matLineGreen.color.set(65280);
      const matLineBlue = gizmoLineMaterial.clone();
      matLineBlue.color.set(255);
      const matLineCyan = gizmoLineMaterial.clone();
      matLineCyan.color.set(65535);
      const matLineMagenta = gizmoLineMaterial.clone();
      matLineMagenta.color.set(16711935);
      const matLineYellow = gizmoLineMaterial.clone();
      matLineYellow.color.set(16776960);
      const matLineGray = gizmoLineMaterial.clone();
      matLineGray.color.set(7895160);
      const matLineYellowTransparent = matLineYellow.clone();
      matLineYellowTransparent.opacity = 0.25;
      const arrowGeometry = new CylinderGeometry(0, 0.05, 0.2, 12, 1, false);
      const scaleHandleGeometry = new BoxGeometry(0.125, 0.125, 0.125);
      const lineGeometry = new BufferGeometry();
      lineGeometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));
      function CircleGeometry(radius, arc) {
        const geometry = new BufferGeometry();
        const vertices = [];
        for (let i = 0; i <= 64 * arc; ++i) {
          vertices.push(0, Math.cos(i / 32 * Math.PI) * radius, Math.sin(i / 32 * Math.PI) * radius);
        }
        geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
        return geometry;
      }
      function TranslateHelperGeometry() {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 1, 1], 3));
        return geometry;
      }
      const gizmoTranslate = {
        X: [
          [new Mesh(arrowGeometry, matRed), [1, 0, 0], [0, 0, -Math.PI / 2], null, "fwd"],
          [new Mesh(arrowGeometry, matRed), [1, 0, 0], [0, 0, Math.PI / 2], null, "bwd"],
          [new Line(lineGeometry, matLineRed)]
        ],
        Y: [
          [new Mesh(arrowGeometry, matGreen), [0, 1, 0], null, null, "fwd"],
          [new Mesh(arrowGeometry, matGreen), [0, 1, 0], [Math.PI, 0, 0], null, "bwd"],
          [new Line(lineGeometry, matLineGreen), null, [0, 0, Math.PI / 2]]
        ],
        Z: [
          [new Mesh(arrowGeometry, matBlue), [0, 0, 1], [Math.PI / 2, 0, 0], null, "fwd"],
          [new Mesh(arrowGeometry, matBlue), [0, 0, 1], [-Math.PI / 2, 0, 0], null, "bwd"],
          [new Line(lineGeometry, matLineBlue), null, [0, -Math.PI / 2, 0]]
        ],
        XYZ: [
          [new Mesh(new OctahedronGeometry(0.1, 0), matWhiteTransparent.clone()), [0, 0, 0], [0, 0, 0]]
        ],
        XY: [
          [new Mesh(new PlaneGeometry(0.295, 0.295), matYellowTransparent.clone()), [0.15, 0.15, 0]],
          [new Line(lineGeometry, matLineYellow), [0.18, 0.3, 0], null, [0.125, 1, 1]],
          [new Line(lineGeometry, matLineYellow), [0.3, 0.18, 0], [0, 0, Math.PI / 2], [0.125, 1, 1]]
        ],
        YZ: [
          [new Mesh(new PlaneGeometry(0.295, 0.295), matCyanTransparent.clone()), [0, 0.15, 0.15], [0, Math.PI / 2, 0]],
          [new Line(lineGeometry, matLineCyan), [0, 0.18, 0.3], [0, 0, Math.PI / 2], [0.125, 1, 1]],
          [new Line(lineGeometry, matLineCyan), [0, 0.3, 0.18], [0, -Math.PI / 2, 0], [0.125, 1, 1]]
        ],
        XZ: [
          [new Mesh(new PlaneGeometry(0.295, 0.295), matMagentaTransparent.clone()), [0.15, 0, 0.15], [-Math.PI / 2, 0, 0]],
          [new Line(lineGeometry, matLineMagenta), [0.18, 0, 0.3], null, [0.125, 1, 1]],
          [new Line(lineGeometry, matLineMagenta), [0.3, 0, 0.18], [0, -Math.PI / 2, 0], [0.125, 1, 1]]
        ]
      };
      const pickerTranslate = {
        X: [
          [new Mesh(new CylinderGeometry(0.2, 0, 1, 4, 1, false), matInvisible), [0.6, 0, 0], [0, 0, -Math.PI / 2]]
        ],
        Y: [
          [new Mesh(new CylinderGeometry(0.2, 0, 1, 4, 1, false), matInvisible), [0, 0.6, 0]]
        ],
        Z: [
          [new Mesh(new CylinderGeometry(0.2, 0, 1, 4, 1, false), matInvisible), [0, 0, 0.6], [Math.PI / 2, 0, 0]]
        ],
        XYZ: [
          [new Mesh(new OctahedronGeometry(0.2, 0), matInvisible)]
        ],
        XY: [
          [new Mesh(new PlaneGeometry(0.4, 0.4), matInvisible), [0.2, 0.2, 0]]
        ],
        YZ: [
          [new Mesh(new PlaneGeometry(0.4, 0.4), matInvisible), [0, 0.2, 0.2], [0, Math.PI / 2, 0]]
        ],
        XZ: [
          [new Mesh(new PlaneGeometry(0.4, 0.4), matInvisible), [0.2, 0, 0.2], [-Math.PI / 2, 0, 0]]
        ]
      };
      const helperTranslate = {
        START: [
          [new Mesh(new OctahedronGeometry(0.01, 2), matHelper), null, null, null, "helper"]
        ],
        END: [
          [new Mesh(new OctahedronGeometry(0.01, 2), matHelper), null, null, null, "helper"]
        ],
        DELTA: [
          [new Line(TranslateHelperGeometry(), matHelper), null, null, null, "helper"]
        ],
        X: [
          [new Line(lineGeometry, matHelper.clone()), [-1e3, 0, 0], null, [1e6, 1, 1], "helper"]
        ],
        Y: [
          [new Line(lineGeometry, matHelper.clone()), [0, -1e3, 0], [0, 0, Math.PI / 2], [1e6, 1, 1], "helper"]
        ],
        Z: [
          [new Line(lineGeometry, matHelper.clone()), [0, 0, -1e3], [0, -Math.PI / 2, 0], [1e6, 1, 1], "helper"]
        ]
      };
      const gizmoRotate = {
        X: [
          [new Line(CircleGeometry(1, 0.5), matLineRed)],
          [new Mesh(new OctahedronGeometry(0.04, 0), matRed), [0, 0, 0.99], null, [1, 3, 1]]
        ],
        Y: [
          [new Line(CircleGeometry(1, 0.5), matLineGreen), null, [0, 0, -Math.PI / 2]],
          [new Mesh(new OctahedronGeometry(0.04, 0), matGreen), [0, 0, 0.99], null, [3, 1, 1]]
        ],
        Z: [
          [new Line(CircleGeometry(1, 0.5), matLineBlue), null, [0, Math.PI / 2, 0]],
          [new Mesh(new OctahedronGeometry(0.04, 0), matBlue), [0.99, 0, 0], null, [1, 3, 1]]
        ],
        E: [
          [new Line(CircleGeometry(1.25, 1), matLineYellowTransparent), null, [0, Math.PI / 2, 0]],
          [new Mesh(new CylinderGeometry(0.03, 0, 0.15, 4, 1, false), matLineYellowTransparent), [1.17, 0, 0], [0, 0, -Math.PI / 2], [1, 1, 1e-3]],
          [new Mesh(new CylinderGeometry(0.03, 0, 0.15, 4, 1, false), matLineYellowTransparent), [-1.17, 0, 0], [0, 0, Math.PI / 2], [1, 1, 1e-3]],
          [new Mesh(new CylinderGeometry(0.03, 0, 0.15, 4, 1, false), matLineYellowTransparent), [0, -1.17, 0], [Math.PI, 0, 0], [1, 1, 1e-3]],
          [new Mesh(new CylinderGeometry(0.03, 0, 0.15, 4, 1, false), matLineYellowTransparent), [0, 1.17, 0], [0, 0, 0], [1, 1, 1e-3]]
        ],
        XYZE: [
          [new Line(CircleGeometry(1, 1), matLineGray), null, [0, Math.PI / 2, 0]]
        ]
      };
      const helperRotate = {
        AXIS: [
          [new Line(lineGeometry, matHelper.clone()), [-1e3, 0, 0], null, [1e6, 1, 1], "helper"]
        ]
      };
      const pickerRotate = {
        X: [
          [new Mesh(new TorusGeometry(1, 0.1, 4, 24), matInvisible), [0, 0, 0], [0, -Math.PI / 2, -Math.PI / 2]]
        ],
        Y: [
          [new Mesh(new TorusGeometry(1, 0.1, 4, 24), matInvisible), [0, 0, 0], [Math.PI / 2, 0, 0]]
        ],
        Z: [
          [new Mesh(new TorusGeometry(1, 0.1, 4, 24), matInvisible), [0, 0, 0], [0, 0, -Math.PI / 2]]
        ],
        E: [
          [new Mesh(new TorusGeometry(1.25, 0.1, 2, 24), matInvisible)]
        ],
        XYZE: [
          [new Mesh(new SphereGeometry(0.7, 10, 8), matInvisible)]
        ]
      };
      const gizmoScale = {
        X: [
          [new Mesh(scaleHandleGeometry, matRed), [0.8, 0, 0], [0, 0, -Math.PI / 2]],
          [new Line(lineGeometry, matLineRed), null, null, [0.8, 1, 1]]
        ],
        Y: [
          [new Mesh(scaleHandleGeometry, matGreen), [0, 0.8, 0]],
          [new Line(lineGeometry, matLineGreen), null, [0, 0, Math.PI / 2], [0.8, 1, 1]]
        ],
        Z: [
          [new Mesh(scaleHandleGeometry, matBlue), [0, 0, 0.8], [Math.PI / 2, 0, 0]],
          [new Line(lineGeometry, matLineBlue), null, [0, -Math.PI / 2, 0], [0.8, 1, 1]]
        ],
        XY: [
          [new Mesh(scaleHandleGeometry, matYellowTransparent), [0.85, 0.85, 0], null, [2, 2, 0.2]],
          [new Line(lineGeometry, matLineYellow), [0.855, 0.98, 0], null, [0.125, 1, 1]],
          [new Line(lineGeometry, matLineYellow), [0.98, 0.855, 0], [0, 0, Math.PI / 2], [0.125, 1, 1]]
        ],
        YZ: [
          [new Mesh(scaleHandleGeometry, matCyanTransparent), [0, 0.85, 0.85], null, [0.2, 2, 2]],
          [new Line(lineGeometry, matLineCyan), [0, 0.855, 0.98], [0, 0, Math.PI / 2], [0.125, 1, 1]],
          [new Line(lineGeometry, matLineCyan), [0, 0.98, 0.855], [0, -Math.PI / 2, 0], [0.125, 1, 1]]
        ],
        XZ: [
          [new Mesh(scaleHandleGeometry, matMagentaTransparent), [0.85, 0, 0.85], null, [2, 0.2, 2]],
          [new Line(lineGeometry, matLineMagenta), [0.855, 0, 0.98], null, [0.125, 1, 1]],
          [new Line(lineGeometry, matLineMagenta), [0.98, 0, 0.855], [0, -Math.PI / 2, 0], [0.125, 1, 1]]
        ],
        XYZX: [
          [new Mesh(new BoxGeometry(0.125, 0.125, 0.125), matWhiteTransparent.clone()), [1.1, 0, 0]]
        ],
        XYZY: [
          [new Mesh(new BoxGeometry(0.125, 0.125, 0.125), matWhiteTransparent.clone()), [0, 1.1, 0]]
        ],
        XYZZ: [
          [new Mesh(new BoxGeometry(0.125, 0.125, 0.125), matWhiteTransparent.clone()), [0, 0, 1.1]]
        ]
      };
      const pickerScale = {
        X: [
          [new Mesh(new CylinderGeometry(0.2, 0, 0.8, 4, 1, false), matInvisible), [0.5, 0, 0], [0, 0, -Math.PI / 2]]
        ],
        Y: [
          [new Mesh(new CylinderGeometry(0.2, 0, 0.8, 4, 1, false), matInvisible), [0, 0.5, 0]]
        ],
        Z: [
          [new Mesh(new CylinderGeometry(0.2, 0, 0.8, 4, 1, false), matInvisible), [0, 0, 0.5], [Math.PI / 2, 0, 0]]
        ],
        XY: [
          [new Mesh(scaleHandleGeometry, matInvisible), [0.85, 0.85, 0], null, [3, 3, 0.2]]
        ],
        YZ: [
          [new Mesh(scaleHandleGeometry, matInvisible), [0, 0.85, 0.85], null, [0.2, 3, 3]]
        ],
        XZ: [
          [new Mesh(scaleHandleGeometry, matInvisible), [0.85, 0, 0.85], null, [3, 0.2, 3]]
        ],
        XYZX: [
          [new Mesh(new BoxGeometry(0.2, 0.2, 0.2), matInvisible), [1.1, 0, 0]]
        ],
        XYZY: [
          [new Mesh(new BoxGeometry(0.2, 0.2, 0.2), matInvisible), [0, 1.1, 0]]
        ],
        XYZZ: [
          [new Mesh(new BoxGeometry(0.2, 0.2, 0.2), matInvisible), [0, 0, 1.1]]
        ]
      };
      const helperScale = {
        X: [
          [new Line(lineGeometry, matHelper.clone()), [-1e3, 0, 0], null, [1e6, 1, 1], "helper"]
        ],
        Y: [
          [new Line(lineGeometry, matHelper.clone()), [0, -1e3, 0], [0, 0, Math.PI / 2], [1e6, 1, 1], "helper"]
        ],
        Z: [
          [new Line(lineGeometry, matHelper.clone()), [0, 0, -1e3], [0, -Math.PI / 2, 0], [1e6, 1, 1], "helper"]
        ]
      };
      function setupGizmo(gizmoMap) {
        const gizmo = new Object3D();
        for (const name in gizmoMap) {
          for (let i = gizmoMap[name].length; i--; ) {
            const object = gizmoMap[name][i][0].clone();
            const position = gizmoMap[name][i][1];
            const rotation = gizmoMap[name][i][2];
            const scale = gizmoMap[name][i][3];
            const tag = gizmoMap[name][i][4];
            object.name = name;
            object.tag = tag;
            if (position) {
              object.position.set(position[0], position[1], position[2]);
            }
            if (rotation) {
              object.rotation.set(rotation[0], rotation[1], rotation[2]);
            }
            if (scale) {
              object.scale.set(scale[0], scale[1], scale[2]);
            }
            object.updateMatrix();
            const tempGeometry = object.geometry.clone();
            tempGeometry.applyMatrix4(object.matrix);
            object.geometry = tempGeometry;
            object.renderOrder = Infinity;
            object.position.set(0, 0, 0);
            object.rotation.set(0, 0, 0);
            object.scale.set(1, 1, 1);
            gizmo.add(object);
          }
        }
        return gizmo;
      }
      this.gizmo = {};
      this.picker = {};
      this.helper = {};
      this.add(this.gizmo["translate"] = setupGizmo(gizmoTranslate));
      this.add(this.gizmo["rotate"] = setupGizmo(gizmoRotate));
      this.add(this.gizmo["scale"] = setupGizmo(gizmoScale));
      this.add(this.picker["translate"] = setupGizmo(pickerTranslate));
      this.add(this.picker["rotate"] = setupGizmo(pickerRotate));
      this.add(this.picker["scale"] = setupGizmo(pickerScale));
      this.add(this.helper["translate"] = setupGizmo(helperTranslate));
      this.add(this.helper["rotate"] = setupGizmo(helperRotate));
      this.add(this.helper["scale"] = setupGizmo(helperScale));
      this.picker["translate"].visible = false;
      this.picker["rotate"].visible = false;
      this.picker["scale"].visible = false;
    }
    // updateMatrixWorld will update transformations and appearance of individual handles
    updateMatrixWorld(force) {
      const space = this.mode === "scale" ? "local" : this.space;
      const quaternion = space === "local" ? this.worldQuaternion : _identityQuaternion;
      this.gizmo["translate"].visible = this.mode === "translate";
      this.gizmo["rotate"].visible = this.mode === "rotate";
      this.gizmo["scale"].visible = this.mode === "scale";
      this.helper["translate"].visible = this.mode === "translate";
      this.helper["rotate"].visible = this.mode === "rotate";
      this.helper["scale"].visible = this.mode === "scale";
      let handles = [];
      handles = handles.concat(this.picker[this.mode].children);
      handles = handles.concat(this.gizmo[this.mode].children);
      handles = handles.concat(this.helper[this.mode].children);
      for (let i = 0; i < handles.length; i++) {
        const handle = handles[i];
        handle.visible = true;
        handle.rotation.set(0, 0, 0);
        handle.position.copy(this.worldPosition);
        let factor;
        if (this.camera.isOrthographicCamera) {
          factor = (this.camera.top - this.camera.bottom) / this.camera.zoom;
        } else {
          factor = this.worldPosition.distanceTo(this.cameraPosition) * Math.min(1.9 * Math.tan(Math.PI * this.camera.fov / 360) / this.camera.zoom, 7);
        }
        handle.scale.set(1, 1, 1).multiplyScalar(factor * this.size / 7);
        if (handle.tag === "helper") {
          handle.visible = false;
          if (handle.name === "AXIS") {
            handle.position.copy(this.worldPositionStart);
            handle.visible = !!this.axis;
            if (this.axis === "X") {
              _tempQuaternion.setFromEuler(_tempEuler.set(0, 0, 0));
              handle.quaternion.copy(quaternion).multiply(_tempQuaternion);
              if (Math.abs(_alignVector.copy(_unitX).applyQuaternion(quaternion).dot(this.eye)) > 0.9) {
                handle.visible = false;
              }
            }
            if (this.axis === "Y") {
              _tempQuaternion.setFromEuler(_tempEuler.set(0, 0, Math.PI / 2));
              handle.quaternion.copy(quaternion).multiply(_tempQuaternion);
              if (Math.abs(_alignVector.copy(_unitY).applyQuaternion(quaternion).dot(this.eye)) > 0.9) {
                handle.visible = false;
              }
            }
            if (this.axis === "Z") {
              _tempQuaternion.setFromEuler(_tempEuler.set(0, Math.PI / 2, 0));
              handle.quaternion.copy(quaternion).multiply(_tempQuaternion);
              if (Math.abs(_alignVector.copy(_unitZ).applyQuaternion(quaternion).dot(this.eye)) > 0.9) {
                handle.visible = false;
              }
            }
            if (this.axis === "XYZE") {
              _tempQuaternion.setFromEuler(_tempEuler.set(0, Math.PI / 2, 0));
              _alignVector.copy(this.rotationAxis);
              handle.quaternion.setFromRotationMatrix(_lookAtMatrix.lookAt(_zeroVector, _alignVector, _unitY));
              handle.quaternion.multiply(_tempQuaternion);
              handle.visible = this.dragging;
            }
            if (this.axis === "E") {
              handle.visible = false;
            }
          } else if (handle.name === "START") {
            handle.position.copy(this.worldPositionStart);
            handle.visible = this.dragging;
          } else if (handle.name === "END") {
            handle.position.copy(this.worldPosition);
            handle.visible = this.dragging;
          } else if (handle.name === "DELTA") {
            handle.position.copy(this.worldPositionStart);
            handle.quaternion.copy(this.worldQuaternionStart);
            _tempVector.set(1e-10, 1e-10, 1e-10).add(this.worldPositionStart).sub(this.worldPosition).multiplyScalar(-1);
            _tempVector.applyQuaternion(this.worldQuaternionStart.clone().invert());
            handle.scale.copy(_tempVector);
            handle.visible = this.dragging;
          } else {
            handle.quaternion.copy(quaternion);
            if (this.dragging) {
              handle.position.copy(this.worldPositionStart);
            } else {
              handle.position.copy(this.worldPosition);
            }
            if (this.axis) {
              handle.visible = this.axis.search(handle.name) !== -1;
            }
          }
          continue;
        }
        handle.quaternion.copy(quaternion);
        if (this.mode === "translate" || this.mode === "scale") {
          const AXIS_HIDE_TRESHOLD = 0.99;
          const PLANE_HIDE_TRESHOLD = 0.2;
          const AXIS_FLIP_TRESHOLD = 0;
          if (handle.name === "X" || handle.name === "XYZX") {
            if (Math.abs(_alignVector.copy(_unitX).applyQuaternion(quaternion).dot(this.eye)) > AXIS_HIDE_TRESHOLD) {
              handle.scale.set(1e-10, 1e-10, 1e-10);
              handle.visible = false;
            }
          }
          if (handle.name === "Y" || handle.name === "XYZY") {
            if (Math.abs(_alignVector.copy(_unitY).applyQuaternion(quaternion).dot(this.eye)) > AXIS_HIDE_TRESHOLD) {
              handle.scale.set(1e-10, 1e-10, 1e-10);
              handle.visible = false;
            }
          }
          if (handle.name === "Z" || handle.name === "XYZZ") {
            if (Math.abs(_alignVector.copy(_unitZ).applyQuaternion(quaternion).dot(this.eye)) > AXIS_HIDE_TRESHOLD) {
              handle.scale.set(1e-10, 1e-10, 1e-10);
              handle.visible = false;
            }
          }
          if (handle.name === "XY") {
            if (Math.abs(_alignVector.copy(_unitZ).applyQuaternion(quaternion).dot(this.eye)) < PLANE_HIDE_TRESHOLD) {
              handle.scale.set(1e-10, 1e-10, 1e-10);
              handle.visible = false;
            }
          }
          if (handle.name === "YZ") {
            if (Math.abs(_alignVector.copy(_unitX).applyQuaternion(quaternion).dot(this.eye)) < PLANE_HIDE_TRESHOLD) {
              handle.scale.set(1e-10, 1e-10, 1e-10);
              handle.visible = false;
            }
          }
          if (handle.name === "XZ") {
            if (Math.abs(_alignVector.copy(_unitY).applyQuaternion(quaternion).dot(this.eye)) < PLANE_HIDE_TRESHOLD) {
              handle.scale.set(1e-10, 1e-10, 1e-10);
              handle.visible = false;
            }
          }
          if (handle.name.search("X") !== -1) {
            if (_alignVector.copy(_unitX).applyQuaternion(quaternion).dot(this.eye) < AXIS_FLIP_TRESHOLD) {
              if (handle.tag === "fwd") {
                handle.visible = false;
              } else {
                handle.scale.x *= -1;
              }
            } else if (handle.tag === "bwd") {
              handle.visible = false;
            }
          }
          if (handle.name.search("Y") !== -1) {
            if (_alignVector.copy(_unitY).applyQuaternion(quaternion).dot(this.eye) < AXIS_FLIP_TRESHOLD) {
              if (handle.tag === "fwd") {
                handle.visible = false;
              } else {
                handle.scale.y *= -1;
              }
            } else if (handle.tag === "bwd") {
              handle.visible = false;
            }
          }
          if (handle.name.search("Z") !== -1) {
            if (_alignVector.copy(_unitZ).applyQuaternion(quaternion).dot(this.eye) < AXIS_FLIP_TRESHOLD) {
              if (handle.tag === "fwd") {
                handle.visible = false;
              } else {
                handle.scale.z *= -1;
              }
            } else if (handle.tag === "bwd") {
              handle.visible = false;
            }
          }
        } else if (this.mode === "rotate") {
          _tempQuaternion2.copy(quaternion);
          _alignVector.copy(this.eye).applyQuaternion(_tempQuaternion.copy(quaternion).invert());
          if (handle.name.search("E") !== -1) {
            handle.quaternion.setFromRotationMatrix(_lookAtMatrix.lookAt(this.eye, _zeroVector, _unitY));
          }
          if (handle.name === "X") {
            _tempQuaternion.setFromAxisAngle(_unitX, Math.atan2(-_alignVector.y, _alignVector.z));
            _tempQuaternion.multiplyQuaternions(_tempQuaternion2, _tempQuaternion);
            handle.quaternion.copy(_tempQuaternion);
          }
          if (handle.name === "Y") {
            _tempQuaternion.setFromAxisAngle(_unitY, Math.atan2(_alignVector.x, _alignVector.z));
            _tempQuaternion.multiplyQuaternions(_tempQuaternion2, _tempQuaternion);
            handle.quaternion.copy(_tempQuaternion);
          }
          if (handle.name === "Z") {
            _tempQuaternion.setFromAxisAngle(_unitZ, Math.atan2(_alignVector.y, _alignVector.x));
            _tempQuaternion.multiplyQuaternions(_tempQuaternion2, _tempQuaternion);
            handle.quaternion.copy(_tempQuaternion);
          }
        }
        handle.visible = handle.visible && (handle.name.indexOf("X") === -1 || this.showX);
        handle.visible = handle.visible && (handle.name.indexOf("Y") === -1 || this.showY);
        handle.visible = handle.visible && (handle.name.indexOf("Z") === -1 || this.showZ);
        handle.visible = handle.visible && (handle.name.indexOf("E") === -1 || this.showX && this.showY && this.showZ);
        handle.material._opacity = handle.material._opacity || handle.material.opacity;
        handle.material._color = handle.material._color || handle.material.color.clone();
        handle.material.color.copy(handle.material._color);
        handle.material.opacity = handle.material._opacity;
        if (!this.enabled) {
          handle.material.opacity *= 0.5;
          handle.material.color.lerp(new Color(1, 1, 1), 0.5);
        } else if (this.axis) {
          if (handle.name === this.axis) {
            handle.material.opacity = 1;
            handle.material.color.lerp(new Color(1, 1, 1), 0.5);
          } else if (this.axis.split("").some(function(a) {
            return handle.name === a;
          })) {
            handle.material.opacity = 1;
            handle.material.color.lerp(new Color(1, 1, 1), 0.5);
          } else {
            handle.material.opacity *= 0.25;
            handle.material.color.lerp(new Color(1, 1, 1), 0.5);
          }
        }
      }
      super.updateMatrixWorld(force);
    }
  };
  TransformControlsGizmo.prototype.isTransformControlsGizmo = true;
  var TransformControlsPlane = class extends Mesh {
    constructor() {
      super(
        new PlaneGeometry(1e5, 1e5, 2, 2),
        new MeshBasicMaterial({ visible: false, wireframe: true, side: DoubleSide, transparent: true, opacity: 0.1, toneMapped: false })
      );
      this.type = "TransformControlsPlane";
    }
    updateMatrixWorld(force) {
      let space = this.space;
      this.position.copy(this.worldPosition);
      if (this.mode === "scale") space = "local";
      _v1.copy(_unitX).applyQuaternion(space === "local" ? this.worldQuaternion : _identityQuaternion);
      _v2.copy(_unitY).applyQuaternion(space === "local" ? this.worldQuaternion : _identityQuaternion);
      _v3.copy(_unitZ).applyQuaternion(space === "local" ? this.worldQuaternion : _identityQuaternion);
      _alignVector.copy(_v2);
      switch (this.mode) {
        case "translate":
        case "scale":
          switch (this.axis) {
            case "X":
              _alignVector.copy(this.eye).cross(_v1);
              _dirVector.copy(_v1).cross(_alignVector);
              break;
            case "Y":
              _alignVector.copy(this.eye).cross(_v2);
              _dirVector.copy(_v2).cross(_alignVector);
              break;
            case "Z":
              _alignVector.copy(this.eye).cross(_v3);
              _dirVector.copy(_v3).cross(_alignVector);
              break;
            case "XY":
              _dirVector.copy(_v3);
              break;
            case "YZ":
              _dirVector.copy(_v1);
              break;
            case "XZ":
              _alignVector.copy(_v3);
              _dirVector.copy(_v2);
              break;
            case "XYZ":
            case "E":
              _dirVector.set(0, 0, 0);
              break;
          }
          break;
        case "rotate":
        default:
          _dirVector.set(0, 0, 0);
      }
      if (_dirVector.length() === 0) {
        this.quaternion.copy(this.cameraQuaternion);
      } else {
        _tempMatrix.lookAt(_tempVector.set(0, 0, 0), _dirVector, _alignVector);
        this.quaternion.setFromRotationMatrix(_tempMatrix);
      }
      super.updateMatrixWorld(force);
    }
  };
  TransformControlsPlane.prototype.isTransformControlsPlane = true;

  // node_modules/fflate/esm/browser.js
  var u8 = Uint8Array;
  var u16 = Uint16Array;
  var i32 = Int32Array;
  var fleb = new u8([
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    2,
    2,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    5,
    5,
    5,
    5,
    0,
    /* unused */
    0,
    0,
    /* impossible */
    0
  ]);
  var fdeb = new u8([
    0,
    0,
    0,
    0,
    1,
    1,
    2,
    2,
    3,
    3,
    4,
    4,
    5,
    5,
    6,
    6,
    7,
    7,
    8,
    8,
    9,
    9,
    10,
    10,
    11,
    11,
    12,
    12,
    13,
    13,
    /* unused */
    0,
    0
  ]);
  var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
  var freb = function(eb, start) {
    var b = new u16(31);
    for (var i = 0; i < 31; ++i) {
      b[i] = start += 1 << eb[i - 1];
    }
    var r = new i32(b[30]);
    for (var i = 1; i < 30; ++i) {
      for (var j = b[i]; j < b[i + 1]; ++j) {
        r[j] = j - b[i] << 5 | i;
      }
    }
    return { b, r };
  };
  var _a = freb(fleb, 2);
  var fl = _a.b;
  var revfl = _a.r;
  fl[28] = 258, revfl[258] = 28;
  var _b = freb(fdeb, 0);
  var fd = _b.b;
  var revfd = _b.r;
  var rev = new u16(32768);
  for (i = 0; i < 32768; ++i) {
    x = (i & 43690) >> 1 | (i & 21845) << 1;
    x = (x & 52428) >> 2 | (x & 13107) << 2;
    x = (x & 61680) >> 4 | (x & 3855) << 4;
    rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
  }
  var x;
  var i;
  var hMap = (function(cd, mb, r) {
    var s = cd.length;
    var i = 0;
    var l = new u16(mb);
    for (; i < s; ++i) {
      if (cd[i])
        ++l[cd[i] - 1];
    }
    var le = new u16(mb);
    for (i = 1; i < mb; ++i) {
      le[i] = le[i - 1] + l[i - 1] << 1;
    }
    var co;
    if (r) {
      co = new u16(1 << mb);
      var rvb = 15 - mb;
      for (i = 0; i < s; ++i) {
        if (cd[i]) {
          var sv = i << 4 | cd[i];
          var r_1 = mb - cd[i];
          var v = le[cd[i] - 1]++ << r_1;
          for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
            co[rev[v] >> rvb] = sv;
          }
        }
      }
    } else {
      co = new u16(s);
      for (i = 0; i < s; ++i) {
        if (cd[i]) {
          co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
        }
      }
    }
    return co;
  });
  var flt = new u8(288);
  for (i = 0; i < 144; ++i)
    flt[i] = 8;
  var i;
  for (i = 144; i < 256; ++i)
    flt[i] = 9;
  var i;
  for (i = 256; i < 280; ++i)
    flt[i] = 7;
  var i;
  for (i = 280; i < 288; ++i)
    flt[i] = 8;
  var i;
  var fdt = new u8(32);
  for (i = 0; i < 32; ++i)
    fdt[i] = 5;
  var i;
  var flm = /* @__PURE__ */ hMap(flt, 9, 0);
  var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
  var shft = function(p) {
    return (p + 7) / 8 | 0;
  };
  var slc = function(v, s, e) {
    if (s == null || s < 0)
      s = 0;
    if (e == null || e > v.length)
      e = v.length;
    return new u8(v.subarray(s, e));
  };
  var ec = [
    "unexpected EOF",
    "invalid block type",
    "invalid length/literal",
    "invalid distance",
    "stream finished",
    "no stream handler",
    ,
    "no callback",
    "invalid UTF-8 data",
    "extra field too long",
    "date not in range 1980-2099",
    "filename too long",
    "stream finishing",
    "invalid zip data"
    // determined by unknown compression method
  ];
  var err = function(ind, msg, nt) {
    var e = new Error(msg || ec[ind]);
    e.code = ind;
    if (Error.captureStackTrace)
      Error.captureStackTrace(e, err);
    if (!nt)
      throw e;
    return e;
  };
  var wbits = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
  };
  var wbits16 = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
    d[o + 2] |= v >> 16;
  };
  var hTree = function(d, mb) {
    var t = [];
    for (var i = 0; i < d.length; ++i) {
      if (d[i])
        t.push({ s: i, f: d[i] });
    }
    var s = t.length;
    var t2 = t.slice();
    if (!s)
      return { t: et, l: 0 };
    if (s == 1) {
      var v = new u8(t[0].s + 1);
      v[t[0].s] = 1;
      return { t: v, l: 1 };
    }
    t.sort(function(a, b) {
      return a.f - b.f;
    });
    t.push({ s: -1, f: 25001 });
    var l = t[0], r = t[1], i0 = 0, i1 = 1, i2 = 2;
    t[0] = { s: -1, f: l.f + r.f, l, r };
    while (i1 != s - 1) {
      l = t[t[i0].f < t[i2].f ? i0++ : i2++];
      r = t[i0 != i1 && t[i0].f < t[i2].f ? i0++ : i2++];
      t[i1++] = { s: -1, f: l.f + r.f, l, r };
    }
    var maxSym = t2[0].s;
    for (var i = 1; i < s; ++i) {
      if (t2[i].s > maxSym)
        maxSym = t2[i].s;
    }
    var tr = new u16(maxSym + 1);
    var mbt = ln(t[i1 - 1], tr, 0);
    if (mbt > mb) {
      var i = 0, dt = 0;
      var lft = mbt - mb, cst = 1 << lft;
      t2.sort(function(a, b) {
        return tr[b.s] - tr[a.s] || a.f - b.f;
      });
      for (; i < s; ++i) {
        var i2_1 = t2[i].s;
        if (tr[i2_1] > mb) {
          dt += cst - (1 << mbt - tr[i2_1]);
          tr[i2_1] = mb;
        } else
          break;
      }
      dt >>= lft;
      while (dt > 0) {
        var i2_2 = t2[i].s;
        if (tr[i2_2] < mb)
          dt -= 1 << mb - tr[i2_2]++ - 1;
        else
          ++i;
      }
      for (; i >= 0 && dt; --i) {
        var i2_3 = t2[i].s;
        if (tr[i2_3] == mb) {
          --tr[i2_3];
          ++dt;
        }
      }
      mbt = mb;
    }
    return { t: new u8(tr), l: mbt };
  };
  var ln = function(n, l, d) {
    return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
  };
  var lc = function(c) {
    var s = c.length;
    while (s && !c[--s])
      ;
    var cl = new u16(++s);
    var cli = 0, cln = c[0], cls = 1;
    var w = function(v) {
      cl[cli++] = v;
    };
    for (var i = 1; i <= s; ++i) {
      if (c[i] == cln && i != s)
        ++cls;
      else {
        if (!cln && cls > 2) {
          for (; cls > 138; cls -= 138)
            w(32754);
          if (cls > 2) {
            w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
            cls = 0;
          }
        } else if (cls > 3) {
          w(cln), --cls;
          for (; cls > 6; cls -= 6)
            w(8304);
          if (cls > 2)
            w(cls - 3 << 5 | 8208), cls = 0;
        }
        while (cls--)
          w(cln);
        cls = 1;
        cln = c[i];
      }
    }
    return { c: cl.subarray(0, cli), n: s };
  };
  var clen = function(cf, cl) {
    var l = 0;
    for (var i = 0; i < cl.length; ++i)
      l += cf[i] * cl[i];
    return l;
  };
  var wfblk = function(out, pos, dat) {
    var s = dat.length;
    var o = shft(pos + 2);
    out[o] = s & 255;
    out[o + 1] = s >> 8;
    out[o + 2] = out[o] ^ 255;
    out[o + 3] = out[o + 1] ^ 255;
    for (var i = 0; i < s; ++i)
      out[o + i + 4] = dat[i];
    return (o + 4 + s) * 8;
  };
  var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
    wbits(out, p++, final);
    ++lf[256];
    var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
    var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
    var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
    var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
    var lcfreq = new u16(19);
    for (var i = 0; i < lclt.length; ++i)
      ++lcfreq[lclt[i] & 31];
    for (var i = 0; i < lcdt.length; ++i)
      ++lcfreq[lcdt[i] & 31];
    var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
    var nlcc = 19;
    for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
      ;
    var flen = bl + 5 << 3;
    var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
    var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
    if (bs >= 0 && flen <= ftlen && flen <= dtlen)
      return wfblk(out, p, dat.subarray(bs, bs + bl));
    var lm, ll, dm, dl;
    wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
    if (dtlen < ftlen) {
      lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
      var llm = hMap(lct, mlcb, 0);
      wbits(out, p, nlc - 257);
      wbits(out, p + 5, ndc - 1);
      wbits(out, p + 10, nlcc - 4);
      p += 14;
      for (var i = 0; i < nlcc; ++i)
        wbits(out, p + 3 * i, lct[clim[i]]);
      p += 3 * nlcc;
      var lcts = [lclt, lcdt];
      for (var it = 0; it < 2; ++it) {
        var clct = lcts[it];
        for (var i = 0; i < clct.length; ++i) {
          var len = clct[i] & 31;
          wbits(out, p, llm[len]), p += lct[len];
          if (len > 15)
            wbits(out, p, clct[i] >> 5 & 127), p += clct[i] >> 12;
        }
      }
    } else {
      lm = flm, ll = flt, dm = fdm, dl = fdt;
    }
    for (var i = 0; i < li; ++i) {
      var sym = syms[i];
      if (sym > 255) {
        var len = sym >> 18 & 31;
        wbits16(out, p, lm[len + 257]), p += ll[len + 257];
        if (len > 7)
          wbits(out, p, sym >> 23 & 31), p += fleb[len];
        var dst = sym & 31;
        wbits16(out, p, dm[dst]), p += dl[dst];
        if (dst > 3)
          wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
      } else {
        wbits16(out, p, lm[sym]), p += ll[sym];
      }
    }
    wbits16(out, p, lm[256]);
    return p + ll[256];
  };
  var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
  var et = /* @__PURE__ */ new u8(0);
  var dflt = function(dat, lvl, plvl, pre, post, st) {
    var s = st.z || dat.length;
    var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
    var w = o.subarray(pre, o.length - post);
    var lst = st.l;
    var pos = (st.r || 0) & 7;
    if (lvl) {
      if (pos)
        w[0] = st.r >> 3;
      var opt = deo[lvl - 1];
      var n = opt >> 13, c = opt & 8191;
      var msk_1 = (1 << plvl) - 1;
      var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
      var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
      var hsh = function(i2) {
        return (dat[i2] ^ dat[i2 + 1] << bs1_1 ^ dat[i2 + 2] << bs2_1) & msk_1;
      };
      var syms = new i32(25e3);
      var lf = new u16(288), df = new u16(32);
      var lc_1 = 0, eb = 0, i = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
      for (; i + 2 < s; ++i) {
        var hv = hsh(i);
        var imod = i & 32767, pimod = head[hv];
        prev[imod] = pimod;
        head[hv] = imod;
        if (wi <= i) {
          var rem = s - i;
          if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
            pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i - bs, pos);
            li = lc_1 = eb = 0, bs = i;
            for (var j = 0; j < 286; ++j)
              lf[j] = 0;
            for (var j = 0; j < 30; ++j)
              df[j] = 0;
          }
          var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
          if (rem > 2 && hv == hsh(i - dif)) {
            var maxn = Math.min(n, rem) - 1;
            var maxd = Math.min(32767, i);
            var ml = Math.min(258, rem);
            while (dif <= maxd && --ch_1 && imod != pimod) {
              if (dat[i + l] == dat[i + l - dif]) {
                var nl = 0;
                for (; nl < ml && dat[i + nl] == dat[i + nl - dif]; ++nl)
                  ;
                if (nl > l) {
                  l = nl, d = dif;
                  if (nl > maxn)
                    break;
                  var mmd = Math.min(dif, nl - 2);
                  var md = 0;
                  for (var j = 0; j < mmd; ++j) {
                    var ti = i - dif + j & 32767;
                    var pti = prev[ti];
                    var cd = ti - pti & 32767;
                    if (cd > md)
                      md = cd, pimod = ti;
                  }
                }
              }
              imod = pimod, pimod = prev[imod];
              dif += imod - pimod & 32767;
            }
          }
          if (d) {
            syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
            var lin = revfl[l] & 31, din = revfd[d] & 31;
            eb += fleb[lin] + fdeb[din];
            ++lf[257 + lin];
            ++df[din];
            wi = i + l;
            ++lc_1;
          } else {
            syms[li++] = dat[i];
            ++lf[dat[i]];
          }
        }
      }
      for (i = Math.max(i, wi); i < s; ++i) {
        syms[li++] = dat[i];
        ++lf[dat[i]];
      }
      pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i - bs, pos);
      if (!lst) {
        st.r = pos & 7 | w[pos / 8 | 0] << 3;
        pos -= 7;
        st.h = head, st.p = prev, st.i = i, st.w = wi;
      }
    } else {
      for (var i = st.w || 0; i < s + lst; i += 65535) {
        var e = i + 65535;
        if (e >= s) {
          w[pos / 8 | 0] = lst;
          e = s;
        }
        pos = wfblk(w, pos + 1, dat.subarray(i, e));
      }
      st.i = s;
    }
    return slc(o, 0, pre + shft(pos) + post);
  };
  var crct = /* @__PURE__ */ (function() {
    var t = new Int32Array(256);
    for (var i = 0; i < 256; ++i) {
      var c = i, k = 9;
      while (--k)
        c = (c & 1 && -306674912) ^ c >>> 1;
      t[i] = c;
    }
    return t;
  })();
  var crc = function() {
    var c = -1;
    return {
      p: function(d) {
        var cr = c;
        for (var i = 0; i < d.length; ++i)
          cr = crct[cr & 255 ^ d[i]] ^ cr >>> 8;
        c = cr;
      },
      d: function() {
        return ~c;
      }
    };
  };
  var adler = function() {
    var a = 1, b = 0;
    return {
      p: function(d) {
        var n = a, m = b;
        var l = d.length | 0;
        for (var i = 0; i != l; ) {
          var e = Math.min(i + 2655, l);
          for (; i < e; ++i)
            m += n += d[i];
          n = (n & 65535) + 15 * (n >> 16), m = (m & 65535) + 15 * (m >> 16);
        }
        a = n, b = m;
      },
      d: function() {
        a %= 65521, b %= 65521;
        return (a & 255) << 24 | (a & 65280) << 8 | (b & 255) << 8 | b >> 8;
      }
    };
  };
  var dopt = function(dat, opt, pre, post, st) {
    if (!st) {
      st = { l: 1 };
      if (opt.dictionary) {
        var dict = opt.dictionary.subarray(-32768);
        var newDat = new u8(dict.length + dat.length);
        newDat.set(dict);
        newDat.set(dat, dict.length);
        dat = newDat;
        st.w = dict.length;
      }
    }
    return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
  };
  var mrg = function(a, b) {
    var o = {};
    for (var k in a)
      o[k] = a[k];
    for (var k in b)
      o[k] = b[k];
    return o;
  };
  var wbytes = function(d, b, v) {
    for (; v; ++b)
      d[b] = v, v >>>= 8;
  };
  var zlh = function(c, o) {
    var lv = o.level, fl2 = lv == 0 ? 0 : lv < 6 ? 1 : lv == 9 ? 3 : 2;
    c[0] = 120, c[1] = fl2 << 6 | (o.dictionary && 32);
    c[1] |= 31 - (c[0] << 8 | c[1]) % 31;
    if (o.dictionary) {
      var h = adler();
      h.p(o.dictionary);
      wbytes(c, 2, h.d());
    }
  };
  function deflateSync(data, opts) {
    return dopt(data, opts || {}, 0, 0);
  }
  function zlibSync(data, opts) {
    if (!opts)
      opts = {};
    var a = adler();
    a.p(data);
    var d = dopt(data, opts, opts.dictionary ? 6 : 2, 4);
    return zlh(d, opts), wbytes(d, d.length - 4, a.d()), d;
  }
  var fltn = function(d, p, t, o) {
    for (var k in d) {
      var val = d[k], n = p + k, op = o;
      if (Array.isArray(val))
        op = mrg(o, val[1]), val = val[0];
      if (val instanceof u8)
        t[n] = [val, op];
      else {
        t[n += "/"] = [new u8(0), op];
        fltn(val, n, t, o);
      }
    }
  };
  var te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
  var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
  var tds = 0;
  try {
    td.decode(et, { stream: true });
    tds = 1;
  } catch (e) {
  }
  function strToU8(str, latin1) {
    if (latin1) {
      var ar_1 = new u8(str.length);
      for (var i = 0; i < str.length; ++i)
        ar_1[i] = str.charCodeAt(i);
      return ar_1;
    }
    if (te)
      return te.encode(str);
    var l = str.length;
    var ar = new u8(str.length + (str.length >> 1));
    var ai = 0;
    var w = function(v) {
      ar[ai++] = v;
    };
    for (var i = 0; i < l; ++i) {
      if (ai + 5 > ar.length) {
        var n = new u8(ai + 8 + (l - i << 1));
        n.set(ar);
        ar = n;
      }
      var c = str.charCodeAt(i);
      if (c < 128 || latin1)
        w(c);
      else if (c < 2048)
        w(192 | c >> 6), w(128 | c & 63);
      else if (c > 55295 && c < 57344)
        c = 65536 + (c & 1023 << 10) | str.charCodeAt(++i) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
      else
        w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
    }
    return slc(ar, 0, ai);
  }
  var exfl = function(ex) {
    var le = 0;
    if (ex) {
      for (var k in ex) {
        var l = ex[k].length;
        if (l > 65535)
          err(9);
        le += l + 4;
      }
    }
    return le;
  };
  var wzh = function(d, b, f, fn, u, c, ce, co) {
    var fl2 = fn.length, ex = f.extra, col = co && co.length;
    var exl = exfl(ex);
    wbytes(d, b, ce != null ? 33639248 : 67324752), b += 4;
    if (ce != null)
      d[b++] = 20, d[b++] = f.os;
    d[b] = 20, b += 2;
    d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
    d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
    var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
    if (y < 0 || y > 119)
      err(10);
    wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
    if (c != -1) {
      wbytes(d, b, f.crc);
      wbytes(d, b + 4, c < 0 ? -c - 2 : c);
      wbytes(d, b + 8, f.size);
    }
    wbytes(d, b + 12, fl2);
    wbytes(d, b + 14, exl), b += 16;
    if (ce != null) {
      wbytes(d, b, col);
      wbytes(d, b + 6, f.attrs);
      wbytes(d, b + 10, ce), b += 14;
    }
    d.set(fn, b);
    b += fl2;
    if (exl) {
      for (var k in ex) {
        var exf = ex[k], l = exf.length;
        wbytes(d, b, +k);
        wbytes(d, b + 2, l);
        d.set(exf, b + 4), b += 4 + l;
      }
    }
    if (col)
      d.set(co, b), b += col;
    return b;
  };
  var wzf = function(o, b, c, d, e) {
    wbytes(o, b, 101010256);
    wbytes(o, b + 8, c);
    wbytes(o, b + 10, c);
    wbytes(o, b + 12, d);
    wbytes(o, b + 16, e);
  };
  function zipSync(data, opts) {
    if (!opts)
      opts = {};
    var r = {};
    var files = [];
    fltn(data, "", r, opts);
    var o = 0;
    var tot = 0;
    for (var fn in r) {
      var _a2 = r[fn], file = _a2[0], p = _a2[1];
      var compression = p.level == 0 ? 0 : 8;
      var f = strToU8(fn), s = f.length;
      var com = p.comment, m = com && strToU8(com), ms = m && m.length;
      var exl = exfl(p.extra);
      if (s > 65535)
        err(11);
      var d = compression ? deflateSync(file, p) : file, l = d.length;
      var c = crc();
      c.p(file);
      files.push(mrg(p, {
        size: file.length,
        crc: c.d(),
        c: d,
        f,
        m,
        u: s != fn.length || m && com.length != ms,
        o,
        compression
      }));
      o += 30 + s + exl + l;
      tot += 76 + 2 * (s + exl) + (ms || 0) + l;
    }
    var out = new u8(tot + 22), oe = o, cdl = tot - o;
    for (var i = 0; i < files.length; ++i) {
      var f = files[i];
      wzh(out, f.o, f, f.f, f.u, f.c.length);
      var badd = 30 + f.f.length + exfl(f.extra);
      out.set(f.c, f.o + badd);
      wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m), o += 16 + badd + (f.m ? f.m.length : 0);
    }
    wzf(out, o, files.length, cdl, oe);
    return out;
  }

  // src/profile.js
  var profile = [
    [2, 16776178],
    [554, 16776178],
    [562, 16710642],
    [578, 16710385],
    [586, 16710385],
    [610, 16644849],
    [626, 16644593],
    [634, 16644592],
    [650, 16579056],
    [666, 16578800],
    [674, 16578799],
    [698, 16513007],
    [706, 16513006],
    [722, 16447214],
    [730, 16447214],
    [738, 16447213],
    [746, 16381677],
    [754, 16381421],
    [778, 16315628],
    [794, 16250091],
    [802, 16249835],
    [810, 16249835],
    [818, 16184298],
    [842, 16118505],
    [850, 16118249],
    [866, 16052712],
    [882, 15986920],
    [890, 15986663],
    [898, 15986663],
    [914, 15920870],
    [922, 15855334],
    [954, 15789285],
    [962, 15723748],
    [970, 15723748],
    [986, 15657955],
    [1010, 15592162],
    [1018, 15526370],
    [1042, 15460576],
    [1058, 15394784],
    [1066, 15394783],
    [1082, 15328990],
    [1090, 15263198],
    [1098, 15263198],
    [1114, 15197405],
    [1130, 15131612],
    [1138, 15131612],
    [1154, 15065819],
    [1170, 15000026],
    [1186, 14934233],
    [1202, 14868440],
    [1210, 14868440],
    [1226, 14802647],
    [1234, 14736855],
    [1250, 14671062],
    [1258, 14671061],
    [1274, 14605269],
    [1282, 14605268],
    [1306, 14473683],
    [1314, 14473682],
    [1322, 14407890],
    [1346, 14342097],
    [1354, 14276560],
    [1370, 14210767],
    [1378, 14210511],
    [1394, 14144718],
    [1402, 14079182],
    [1418, 14078925],
    [1450, 13947339],
    [1458, 13881803],
    [1466, 13881546],
    [1490, 13750217],
    [1514, 13684424],
    [1522, 13618631],
    [1530, 13618631],
    [1538, 13618375],
    [1546, 13552838],
    [1570, 13486789],
    [1586, 13420996],
    [1594, 13355460],
    [1602, 13355459],
    [1618, 13289667],
    [1642, 13223617],
    [1658, 13157824],
    [1666, 13092288],
    [1682, 13026495],
    [1690, 13026495],
    [1706, 12960702],
    [1714, 12894910],
    [1730, 12894909],
    [1746, 12829116],
    [1754, 12763324],
    [1762, 12763323],
    [1802, 12631737],
    [1810, 12565945],
    [1818, 12565944],
    [1850, 12434359],
    [1858, 12434358],
    [1874, 12368566],
    [1882, 12302773],
    [1898, 12237237],
    [1906, 12236980],
    [1922, 12171187],
    [1930, 12171187],
    [1954, 12039858],
    [1962, 12039601],
    [1970, 12039601],
    [1994, 11908272],
    [2018, 11842479],
    [2026, 11842222],
    [2034, 11776686],
    [2042, 11776430],
    [2050, 11710893],
    [2066, 11710637],
    [2074, 11645100],
    [2098, 11579307],
    [2106, 11579051],
    [2122, 11513258],
    [2138, 11447721],
    [2146, 11447465],
    [2178, 11316136],
    [2186, 11315879],
    [2194, 11250343],
    [2210, 11250086],
    [2218, 11184550],
    [2234, 11184293],
    [2250, 11118757],
    [2258, 11052964],
    [2290, 10987171],
    [2306, 10921378],
    [2314, 10921378],
    [2330, 10855585],
    [2362, 10789792],
    [2378, 10723999],
    [2386, 10723999],
    [2402, 10658207],
    [2410, 10658206],
    [2426, 10592414],
    [2434, 10592413],
    [2450, 10526621],
    [2458, 10526620],
    [2466, 10460828],
    [2482, 10460828],
    [2498, 10395035],
    [2522, 10329242],
    [2554, 10263449],
    [2570, 10197656],
    [2578, 10197656],
    [2594, 10131864],
    [2602, 10131863],
    [2610, 10131863],
    [2626, 10066070],
    [2642, 10000534],
    [2650, 10000278],
    [2682, 9934485],
    [2690, 9934484],
    [2722, 9868691],
    [2738, 9802899],
    [2746, 9802899],
    [2754, 9737362],
    [2762, 9737362],
    [2770, 9737106],
    [2810, 9671313],
    [2818, 9605776],
    [2826, 9605520],
    [2842, 9605520],
    [2858, 9539983],
    [2866, 9539727],
    [2890, 9474190],
    [2906, 9473934],
    [2930, 9408141],
    [2938, 9408141],
    [2962, 9342604],
    [2978, 9276812],
    [2986, 9276812],
    [3026, 9211019],
    [3034, 9211019],
    [3042, 9210763],
    [3050, 9210762],
    [3074, 9145226],
    [3098, 9079433],
    [3114, 9079433],
    [3130, 9079177],
    [3146, 9013640],
    [3170, 9013384],
    [3194, 8947847],
    [3202, 8947847],
    [3218, 8947591],
    [3226, 8882055],
    [3242, 8882054],
    [3258, 8882054],
    [3274, 8816262],
    [3298, 8816261],
    [3314, 8816005],
    [3330, 8750469],
    [3338, 8750469],
    [3362, 8750468],
    [3370, 8750212],
    [3386, 8684676],
    [3394, 8684676],
    [3418, 8684675],
    [3434, 8684419],
    [3442, 8618883],
    [3482, 8618883],
    [3490, 8618882],
    [3506, 8618626],
    [3530, 8553090],
    [3562, 8553090],
    [3578, 8553089],
    [3602, 8487297],
    [3690, 8487297],
    [3698, 8487296],
    [3706, 8421504],
    [4090, 8421504]
  ];

  // src/texture.js
  var material = {
    "-defines": ["FANCY"],
    "+defines": ["USE_UV_ANIM"],
    "+states": ["DisableDepthWrite", "DisableAlphaWrite"],
    "+samplerStates": [{ samplerIndex: 0, textureFilter: "Bilinear" }],
    depthFunc: "LessEqual",
    depthBias: -4,
    slopeScaledDepthBias: -0.1,
    depthBiasOGL: -4,
    slopeScaledDepthBiasOGL: -0.1,
    blendSrc: "DestColor",
    blendDst: "SourceColor"
  };
  var heldMaterial = {
    ...material,
    "+defines": ["USE_EMISSIVE"],
    "+states": ["Blending", "DisableDepthWrite", "DisableAlphaWrite"],
    "+samplerStates": [{ samplerIndex: 0, textureFilter: "Bilinear", textureWrap: "Clamp" }]
  };
  var size = 64;
  var steps = 12;
  function brightness(gap, height) {
    const clamp = (x) => Math.max(0, Math.min(x, 1));
    return Math.round(steps * clamp(1 - Math.abs(gap) / height) * clamp(1 + gap * 1.6));
  }
  var channels = (color) => color.slice(1).match(/../g).map((n) => parseInt(n, 16));
  var white = channels(defaults.color);
  var curve = profile.map(([r, rgb]) => [r, ...[16, 8, 0].map((shift) => (rgb >> shift & 255) - 128)]);
  function pixels(light, level, held = false) {
    const data = new Uint8Array(size * size * 4);
    const gain = channels(light.color).map((value, c) => value / white[c] * light.brightness * level / steps);
    const weight = light.type === "line" ? 1.44 / light.samples : 1;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const r = ((2 * x + 1 - size) ** 2 + (2 * y + 1 - size) ** 2) / light.radius ** 2, n = (y * size + x) * 4;
      let lo = 0, hi = curve.length - 1;
      while (hi - lo > 1) {
        const mid = hi + lo >> 1;
        if (curve[mid][0] < r) lo = mid;
        else hi = mid;
      }
      const a = curve[lo], b = curve[hi], f = Math.min(1, (r - a[0]) / (b[0] - a[0]));
      for (let c = 0; c < 3; c++) {
        const amount = gain[c] * (a[c + 1] + (b[c + 1] - a[c + 1]) * f);
        const value = weight === 1 ? amount : 127 * ((1 + amount / 127) ** weight - 1);
        data[n + c] = 128 + Math.min(127, Math.round(value));
      }
      data[n + 3] = held ? 3 : 255;
    }
    return data;
  }
  var table = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = i & 1 ? 3988292384 ^ i >>> 1 : i >>> 1;
    return i;
  });
  var u32 = (n) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]);
  function join(...items) {
    const bytes = new Uint8Array(items.reduce((n, v) => n + v.length, 0));
    let offset = 0;
    for (const v of items) {
      bytes.set(v, offset);
      offset += v.length;
    }
    return bytes;
  }
  function chunk(type, data = new Uint8Array()) {
    const b = join(strToU8(type), data);
    let crc2 = -1;
    for (const v of b) crc2 = table[(crc2 ^ v) & 255] ^ crc2 >>> 8;
    return join(u32(data.length), b, u32(~crc2));
  }
  function png(rgba, width, height) {
    const stride = width * 4, raw = new Uint8Array(height * (stride + 1));
    for (let i = 0; i < height; i++) raw.set(rgba.subarray(i * stride, (i + 1) * stride), i * (stride + 1) + 1);
    return join(
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", join(u32(width), u32(height), new Uint8Array([8, 6, 0, 0, 0]))),
      chunk("IDAT", zlibSync(raw)),
      chunk("IEND")
    );
  }
  var texture = (light, level) => png(pixels(light, level), size, size);
  var projections = {
    entity: { parent: "entity_beam_additive", material, texture, uv_anim: { offset: [0, 0], scale: [1, 1] } },
    attachable: {
      parent: "entity_emissive_alpha_one_sided",
      material: heldMaterial,
      texture: (light, level) => png(pixels(light, level, true), size, size)
    }
  };

  // src/ui/preview.js
  function world(bone, point) {
    bone.mesh.updateWorldMatrix(true, false);
    return bone.mesh.localToWorld(new THREE.Vector3(...point).sub(new THREE.Vector3(...bone.origin)));
  }
  function local(bone, point) {
    return bone.mesh.worldToLocal(point.clone()).add(new THREE.Vector3(...bone.origin)).toArray();
  }
  function disposeScene(root) {
    root?.removeFromParent();
    root?.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
  }
  function plane(size2, material2) {
    const node = new THREE.Mesh(new THREE.PlaneGeometry(size2, size2), new THREE.MeshBasicMaterial(material2));
    node.rotation.x = -Math.PI / 2;
    return node;
  }
  var LightPreview = class {
    constructor(c) {
      this.c = c;
      this.events = [];
    }
    rebuild() {
      this.stop();
      this.controls?.detach();
      disposeScene(this.root);
      const s = this.c.state;
      this.root = new THREE.Group();
      this.root.name = "simple_light_preview";
      scene.add(this.root);
      this.markers = [];
      this.floor = plane(96, { color: 3422013, side: THREE.DoubleSide });
      const lines = [];
      for (let i = -48; i <= 48; i += 16) lines.push(i, 0, -48, i, 0, 48, -48, 0, i, 48, 0, i);
      const gridGeo = new THREE.BufferGeometry();
      gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
      this.grid = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 4804441 }));
      this.root.add(this.floor, this.grid);
      this.rows = s.config.lights.map((light, i) => {
        const bone = Group.all.find((g) => g.uuid === light.bone);
        if (!bone?.mesh) return null;
        const handles = {};
        for (const key of positions(light)) {
          const handle = new THREE.Mesh(
            new THREE.SphereGeometry(0.44, 14, 10),
            new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true })
          );
          handle.userData = { index: i, end: key };
          handle.renderOrder = 100;
          this.root.add(handle);
          this.markers.push(handle);
          handles[key] = handle;
        }
        let line;
        if (light.type === "line") {
          line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ depthTest: false, depthWrite: false, transparent: true }));
          line.renderOrder = 99;
          this.root.add(line);
        }
        const spots = Array.from({ length: count(light) }, () => {
          const spot = plane(32, {
            transparent: true,
            blending: THREE.CustomBlending,
            blendSrc: THREE.DstColorFactor,
            blendDst: THREE.SrcColorFactor,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
            depthWrite: false,
            toneMapped: false
          });
          const uv = spot.geometry.attributes.uv;
          for (let i2 = 0; i2 < uv.count; i2++) uv.setXY(i2, (0.5 + uv.getX(i2) * (size - 1)) / size, (0.5 + uv.getY(i2) * (size - 1)) / size);
          const map = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size, THREE.RGBAFormat);
          map.magFilter = map.minFilter = THREE.LinearFilter;
          spot.material.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace("#include <colorspace_fragment>", "").replace("#include <encodings_fragment>", "");
          };
          spot.material.map = map;
          spot.renderOrder = 5;
          this.root.add(spot);
          return spot;
        });
        return { handles, bone, line, spots };
      });
      this.update();
      const target = this.rows[s.selected]?.handles[s.end];
      if (target && Preview.selected) {
        if (!this.controls) this.setupControls();
        this.controls.camera = Preview.selected.camera;
        this.controls.attach(target);
        Transformer.visible = false;
      }
    }
    update() {
      if (!this.root) return;
      const s = this.c.state, y = s.config.ground;
      this.floor.visible = this.grid.visible = s.floor && s.config.lights.length > 0;
      this.floor.position.y = y + 0.025;
      this.grid.position.y = y + 0.05;
      this.rows.forEach((row, i) => {
        if (!row) return;
        const light = s.config.lights[i], { handles, bone, line, spots } = row;
        const color = light.enabled ? light.color : "#888888";
        for (const [key, node] of Object.entries(handles)) {
          if (!this.drag || this.controls.object !== node) node.position.copy(world(bone, light[key]));
          node.material.color.set(s.selected === i && s.end === key ? "#ffffff" : color);
          node.visible = light.enabled || s.selected === i;
          node.scale.setScalar(s.selected === i ? 1 : 0.8);
        }
        const a = handles.a.position, b = handles.b?.position ?? a;
        if (line) {
          line.visible = handles.a.visible;
          line.geometry.setFromPoints([a, b]);
          line.geometry.computeBoundingSphere();
          line.material.color.set(color);
        }
        const signature = [light.color, light.brightness, light.radius, light.samples].join("/");
        spots.forEach((spot, k) => {
          spot.position.copy(a).lerp(b, (k + 0.5) / spots.length);
          const level = brightness((spot.position.y - y) / 16, light.height);
          spot.visible = light.enabled && s.floor && level > 0 && light.brightness > 0;
          spot.position.y = y + 0.075;
          if (spot.visible && (row.signature !== signature || spot.userData.level !== level)) {
            const map = spot.material.map;
            map.image.data = pixels(light, level);
            map.needsUpdate = true;
            spot.userData.level = level;
          } else if (!spot.visible) spot.userData.level = null;
        });
        row.signature = signature;
      });
      this.root.updateMatrixWorld(true);
    }
    setupControls() {
      const ctrl = this.controls = new TransformControls(Preview.selected.camera, document.createElement("canvas"));
      document.removeEventListener("pointerup", ctrl._onPointerUp);
      scene.add(ctrl);
      ctrl.setSize(0.72);
      ctrl.addEventListener("mouseDown", () => {
        this.drag = { view: this.view, orbit: this.view.controls.enabled };
        this.view.controls.enabled = false;
      });
      const move = (preview) => {
        const { selected, end } = this.c.state;
        this.c.change(end, local(this.rows[selected].bone, ctrl.object.position), preview);
      };
      ctrl.addEventListener("objectChange", () => {
        if (this.drag) move(true);
      });
      ctrl.addEventListener("mouseUp", () => {
        if (this.drag) {
          this.stop();
          move(false);
        }
      });
      const on = (type, fn) => {
        document.addEventListener(type, fn, true);
        this.events.push([type, fn]);
      };
      for (const kind of ["down", "move", "up"]) on("pointer" + kind, (e) => this.pointer(e, kind));
      const cancel = () => {
        if (this.drag) {
          this.stop();
          this.c.refresh();
        }
      };
      on("pointercancel", cancel);
      on("keydown", (e) => {
        if (e.key === "Escape" && this.drag) {
          e.preventDefault();
          e.stopImmediatePropagation();
          cancel();
        }
      });
    }
    pointer(e, kind) {
      if (!this.c.active()) return;
      const view = this.drag?.view ?? Preview.all.find((p) => !p.offscreen && p.canvas === e.target);
      if (!view) return;
      const rect = view.canvas.getBoundingClientRect();
      const pointer = { x: 2 * (e.clientX - rect.left) / rect.width - 1, y: 1 - 2 * (e.clientY - rect.top) / rect.height, button: kind === "move" ? -1 : e.button };
      const ctrl = this.controls;
      if (ctrl?.object) {
        ctrl.camera = view.camera;
        ctrl.updateMatrixWorld(true);
        if (!this.drag) ctrl.pointerHover(pointer);
        if (this.drag || ctrl.axis && (kind === "move" || e.button === 0)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (kind === "down") {
            this.view = view;
            ctrl.pointerDown(pointer);
          } else if (kind === "move") ctrl.pointerMove(pointer);
          else ctrl.pointerUp(pointer);
          return;
        }
      }
      if (kind !== "down" || e.button !== 0) return;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(pointer, view.camera);
      const hit = ray.intersectObjects(this.markers.filter((n) => n.visible))[0];
      if (hit) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const { index, end } = hit.object.userData;
        this.c.select(index, end);
      }
    }
    stop() {
      if (!this.drag) return;
      this.drag.view.controls.enabled = this.drag.orbit;
      this.drag = null;
      this.controls.dragging = false;
      this.controls.axis = null;
    }
    dispose() {
      this.stop();
      this.controls?.detach();
      this.controls?.removeFromParent();
      this.controls?.dispose();
      this.controls = null;
      for (const [type, fn] of this.events.splice(0)) document.removeEventListener(type, fn, true);
      disposeScene(this.root);
      this.root = this.rows = this.markers = this.view = null;
    }
  };

  // src/ui/controller.js
  var Controller = class {
    constructor() {
      this.state = { config: fresh(), selected: 0, end: "a", bones: {}, bind: "", floor: true };
      this.preview = new LightPreview(this);
    }
    get config() {
      return valid(Project?.simple_light) ? Project.simple_light : fresh();
    }
    active() {
      return !!Project && Format?.id === "bedrock" && Modes.selected?.id === "simple_light";
    }
    leave() {
      this.preview.dispose();
    }
    refresh() {
      if (!this.active()) return this.leave();
      const s = this.state;
      if (this.project !== Project) {
        this.leave();
        this.project = Project;
        Object.assign(s, { selected: 0, end: "a", bind: "", floor: true });
      }
      s.bones = Object.fromEntries(Group.all.map((g) => [g.uuid, g.name]));
      const group = Group.first_selected ?? Group.selected?.[0] ?? (Group.selected?.uuid ? Group.selected : Cube.selected[0]?.parent);
      if (!s.bones[s.bind]) s.bind = s.bones[group?.uuid] ? group.uuid : Group.all[0]?.uuid ?? "";
      s.config = copy(this.config);
      this.select(s.selected, s.end);
    }
    enter() {
      this.state.bind = "";
      this.refresh();
    }
    select(index, end = "a") {
      const s = this.state;
      s.selected = Math.max(0, Math.min(s.config.lights.length - 1, index));
      s.end = s.config.lights[s.selected]?.type === "line" ? end : "a";
      if (this.active()) this.preview.rebuild();
    }
    edit(label, fn) {
      const data = copy(this.config);
      fn(data);
      if (JSON.stringify(data) !== JSON.stringify(this.config)) {
        Undo.initEdit({ simple_light: true });
        Project.simple_light = data;
        Undo.finishEdit(label);
      }
      this.refresh();
    }
    add(type) {
      const s = this.state, bone = Group.all.find((g) => g.uuid === s.bind) ?? Group.all[0];
      if (!bone) return Blockbench.showQuickMessage("请先在编辑模式下添加骨骼。");
      const light = createLight(type, this.config.lights, bone);
      s.selected = this.config.lights.length;
      s.end = "a";
      this.edit("添加" + roles[type], (d) => d.lights.push(light));
    }
    duplicate() {
      const s = this.state, light = copy(this.config.lights[s.selected]);
      let i = 1, name = light.name + " 副本";
      while (this.config.lights.some((l) => l.name === name)) name = light.name + " 副本 " + ++i;
      light.name = name;
      this.edit("复制光源", (d) => d.lights.splice(++s.selected, 0, light));
    }
    remove() {
      this.edit("删除光源", (d) => d.lights.splice(this.state.selected, 1));
    }
    toggle(i) {
      this.edit(this.config.lights[i].enabled ? "关闭光源" : "启用光源", (d) => d.lights[i].enabled = !d.lights[i].enabled);
    }
    // The scene and both panels share a draft. Only the final value reaches Undo.
    change(key, value, preview = false) {
      const s = this.state;
      if (key === "samples") value = Math.round(value);
      if (typeof value === "number") value = round(value);
      if (Array.isArray(value)) value = value.map(round);
      const write = (d) => {
        if (key === "ground") d.ground = value;
        else d.lights[s.selected][key] = value;
      };
      if (preview) {
        write(s.config);
        if (key === "samples") this.preview.rebuild();
        else this.preview.update();
      } else {
        this.edit(key === "ground" ? "移动预览地面" : key === "a" || key === "b" ? "移动光源" : "修改光源属性", write);
      }
    }
  };

  // src/ui/fields.js
  var numericId = 0;
  var NumberInput = {
    props: ["value", "min", "max", "step", "axis", "label"],
    data() {
      return { draft: null };
    },
    mounted() {
      const vm = this;
      this.slider = new NumSlider("simple_light_value_" + ++numericId, {
        name: this.axis ? `${this.label} ${this.axis}` : this.label,
        private: true,
        color: this.axis?.toLowerCase(),
        settings: { min: this.min, max: this.max, default: Math.max(this.min ?? 0, 0) },
        getInterval(event = {}) {
          return (vm.step ?? 0.1) * (event.shiftKey ? 0.25 : 1) * (event.ctrlOrCmd ? 0.1 : 1);
        },
        get() {
          return vm.draft ?? vm.value ?? 0;
        },
        onBefore() {
          vm.start = vm.value ?? 0;
          vm.draft = vm.start;
        },
        change(modify) {
          const next = modify(vm.draft ?? vm.value ?? 0);
          if (!Number.isFinite(next)) return;
          vm.draft = Math.min(vm.max ?? Infinity, Math.max(vm.min ?? -Infinity, next));
          vm.$emit("preview", vm.draft);
        },
        onAfter() {
          const value = vm.draft;
          vm.draft = null;
          if (value !== null && value !== vm.start) vm.$emit("change", value);
          else vm.$emit("cancel");
          vm.$nextTick(() => vm.slider?.update());
        }
      });
      this.$el.append(this.slider.node);
      this.slider.update();
    },
    watch: {
      value() {
        this.slider?.update();
      },
      min(value) {
        if (this.slider) {
          this.slider.settings.min = value;
          this.slider.update();
        }
      },
      max(value) {
        if (this.slider) {
          this.slider.settings.max = value;
          this.slider.update();
        }
      }
    },
    beforeDestroy() {
      this.slider?.delete();
      this.slider = null;
    },
    template: `<div class="sl-number-input"></div>`
  };
  var Field = {
    components: { "sl-input": NumberInput },
    props: ["label", "value", "min", "max", "step", "tip"],
    template: `<div class="sl-field" :title="tip"><span>{{ label }}</span><sl-input :label="label" :value="value" :min="min" :max="max" :step="step" @preview="$emit('preview',$event)" @change="$emit('change',$event)" @cancel="$emit('cancel')"></sl-input></div>`
  };
  var Vector = {
    components: { "sl-input": NumberInput },
    props: ["label", "value", "min", "step", "reset", "resetTip", "note"],
    methods: { compose(i, n) {
      const v = [...this.value];
      v[i] = n;
      return v;
    } },
    template: `<div class="sl-vector"><div class="sl-vector-label"><span>{{ label }}</span><span v-if="note" class="sl-tag">{{ note }}</span><i v-if="reset" class="material-icons sl-reset" :title="resetTip" @click="$emit('reset')">replay</i></div>
    <div><sl-input v-for="(axis,i) in ['X','Y','Z']" :key="axis" :axis="axis" :label="label" :value="value[i]" :min="min" :step="step" @preview="$emit('preview',compose(i,$event))" @change="$emit('change',compose(i,$event))" @cancel="$emit('cancel')"></sl-input></div></div>`
  };

  // src/export-readme.js
  var export_readme_default = '### 资源包片段\n\n将 `RP/` 中的文件复制到资源包，合并 `merge/` 中的片段\n\n| 片段 | 合并方式 |\n| --- | --- |\n| 实体或附着物 | 在 `description` 中合并模型、材质、纹理和动画别名，追加脚本和渲染控制器，更新 `queryable_geometry` |\n| 模型 | 将采样骨骼添加到 `bones` |\n| 渲染控制器 | 将对应控制器的 `rebuild_animation_matrices` 设为 `true` |\n| 材质 | 将材质定义添加到 `materials/entity.material` 中的 `materials` |\n\n- `queryable_geometry` 对应的模型需要包含采样骨骼及其父骨骼\n- 新建 `entity.material` 时，在 `materials` 中添加 `"version": "1.0.0"`\n- 重新导出时替换上次生成的文件和片段\n';

  // src/runtime.js
  var axes = ["x", "y", "z"];
  var directions = [["x", -1], ["x", 1], ["z", -1], ["z", 1]];
  var inset = 2e-3;
  var list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  var when = (condition, body) => `${condition}?{${body}};`;
  var tags = ["pickaxe", "axe", "shovel", "hoe", "shears"].map((tool) => `'minecraft:is_${tool}_item_destructible'`).concat("'not_feature_replaceable'").join(",");
  function owner(isItem) {
    const player = isItem ? "q.is_owner_identifier_any('minecraft:player')" : "0";
    const tick = "t.sl_tick=math.floor(q.life_time*20+0.001);v.sl_alpha=math.clamp(q.frame_alpha,0,1);";
    const moved = axes.map((a) => `math.abs(v.sl_${a}-v.sl_curr_${a})`).join("+");
    return [
      when("v.sl_active", `v.sl_player=${player};v.sl_units=v.sl_player?16/0.9375:16;v.sl_top=v.sl_player?-1:0;v.sl_lift=v.sl_player?1.62:0;` + axes.map((a, i) => `v.sl_${a}=q.position(${i});v.sl_f${a}=math.floor(v.sl_${a});`).join("") + "v.sl_cos=math.cos(q.body_y_rotation);v.sl_sin=math.sin(q.body_y_rotation);"),
      when("v.sl_active", tick + `v.sl_reset=!v.sl_ready||t.sl_tick<v.sl_tick||t.sl_tick-v.sl_tick>1||q.delta_time>0.25||(${moved})>4;` + when("v.sl_reset", "v.sl_warm=0;v.sl_stamp=-1;") + axes.map((a) => `v.sl_reset?{v.sl_prev_${a}=v.sl_${a};}:{t.sl_tick!=v.sl_tick?{v.sl_prev_${a}=v.sl_curr_${a};};};v.sl_curr_${a}=v.sl_${a};v.sl_shift_${a}=(v.sl_curr_${a}-v.sl_prev_${a})*(1-v.sl_alpha);`).join("") + "v.sl_tick=t.sl_tick;v.sl_ready=1;v.sl_warm=math.min(0.1,v.sl_warm+math.clamp(q.delta_time,0,0.05));")
    ];
  }
  function column(p, i, previous) {
    const x = i % 3, z = Math.floor(i / 3);
    const read = `${p}hit${i}=q.relative_block_has_any_tag(t.sl_x,t.sl_y,t.sl_z,${tags});`;
    let body = `t.sl_x=${p}ox+(${x - 1});t.sl_z=${p}oz+(${z - 1});t.sl_y=v.sl_top;` + read + when("!" + p + "hit" + i, "t.sl_y=t.sl_y-1;" + read).repeat(2) + `${p}h${i}=t.sl_y;`;
    if (previous) for (let j = 0; j < 9; j++) {
      const dx = j % 3 - x, dz = Math.floor(j / 3) - z;
      if (Math.max(Math.abs(dx), Math.abs(dz)) > 1) continue;
      const match = `${p}ox-${previous}ox==${dx}&&${p}oz-${previous}oz==${dz}`;
      body = `(${match})?{${p}hit${i}=${previous}hit${j};${p}h${i}=${previous}h${j};}:{${body}};`;
    }
    return body + `${p}h${i}=${p}hit${i}?${p}h${i}:-4;`;
  }
  function cuts(p, a, sides, force = false) {
    const id = (i, j) => a === "x" ? i + 3 * j : j + 3 * i;
    const changed = (i) => list(3, (j) => {
      const differs = (key) => `${p}${key}${id(i, j)}!=${p}${key}${id(i + 1, j)}`;
      return differs("h") + (sides ? `||(${p}depth>=0&&${differs("top")})` : "");
    }).join("||");
    return `t.sl_f=${p}l${a}-${p}o${a};t.sl_cut=4-math.floor(4*t.sl_f+0.5);${p}${a}cut=t.sl_cut;t.sl_d=1-t.sl_cut*0.25-t.sl_f;` + (force ? "t.sl_left=t.sl_d;t.sl_right=t.sl_d;" : `t.sl_left=(${changed(0)})?t.sl_d:0;t.sl_right=(${changed(1)})?t.sl_d:0;`) + list(9, (i) => `${p}${a}e${i}=${i / 4 - 1}+(t.sl_cut==${i}?t.sl_left:(t.sl_cut+4==${i}?t.sl_right:0));`).join("") + list(8, (i) => `${p}${a}o${i}=t.sl_cut${i < 4 ? ">" : "+4<="}${i};`).join("");
  }
  var halfFace = 8 / 1024;
  var faceScale = (width, height) => [width, height].map((span) => `${span}*v.sl_units*${0.5 / halfFace}`).concat(1);
  function quad(i, v0, v1, n = 8) {
    const uv = (k) => (0.5 + k * (size - 1) / n) / size;
    const x = uv(i), u = uv(i + 1), y = uv(v1), v = uv(v0);
    const r = halfFace;
    return {
      normalized_uvs: true,
      positions: [[-r, -r, 0], [r, -r, 0], [r, r, 0], [-r, r, 0]],
      normals: [[0, 0, -1]],
      uvs: [[x, v], [u, v], [u, y], [x, y]],
      polys: [[[0, 0, 0], [1, 0, 1], [2, 0, 2], [3, 0, 3]]]
    };
  }
  function grid(alias, p, flat = false) {
    const root = alias + "_world", center = alias + "_center", pivot = [0, 0, 0];
    const bones = [{ name: root, pivot }, { name: center, parent: root, pivot }], visibility = [];
    const tracks = {
      [root]: { rotation: [0, "-q.body_y_rotation", 0] },
      [center]: { position: [p + "x*v.sl_units", `(1+v.sl_lift-(v.sl_y-v.sl_fy)+v.sl_shift_y+${inset})*v.sl_units`, "-" + p + "z*v.sl_units"] }
    };
    if (flat) {
      const name = alias + "_face";
      bones.push({ name, parent: center, pivot, poly_mesh: quad(0, 0, 1, 1) });
      tracks[name] = { rotation: [-90, 0, 0], position: [0, p + "h4*v.sl_units", 0], scale: faceScale(2, 2) };
      return { bones, tracks, visibility };
    }
    const span = (a, i, op) => `(${p}${a}e${i + 1}${op}${p}${a}e${i})`;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      if ((i === 0 || i === 7) && (j === 0 || j === 7)) continue;
      const name = `${alias}_${i}_${j}`;
      const row = (y) => `(${p}xo${i}?${p}h${3 * y + (i < 4 ? 0 : 2)}:${p}h${3 * y + 1})`;
      const h = `(${p}zo${j}?${row(j < 4 ? 0 : 2)}:${row(1)})`;
      bones.push({ name, parent: center, pivot, poly_mesh: quad(i, 7 - j, 8 - j) });
      tracks[name] = {
        rotation: [-90, 0, 0],
        position: [span("x", i, "+") + "*0.5*v.sl_units", h + "*v.sl_units", span("z", j, "+") + "*(-0.5)*v.sl_units"],
        scale: faceScale(span("x", i, "-"), span("z", j, "-"))
      };
      visibility.push({ [name]: h + ">-4" });
    }
    return { bones, tracks, visibility };
  }
  function lineWalls(p, prefix, light, limit, add) {
    const delta = (a) => `(${prefix}b${a}-${prefix}a${a})`;
    const exits = [], folds = [];
    for (const [index, [axis, sign]] of directions.entries()) {
      const x = axis === "x", a = x ? "z" : "x", step = sign * (x ? 1 : 3), w = p + "w" + index + "_";
      const intersect = (gap, base, body) => when(
        `math.abs(${delta(axis)})>0.00001`,
        `t.sl_dt=${sign}*(${gap})/${delta(axis)};t.sl_cross=${p}l${a}-${p}o${a}+t.sl_dt*${delta(a)};t.sl_y=${p}ly+t.sl_dt*${delta("y")}-${base};` + when(`math.abs(t.sl_dt)<=${0.5 / count(light)}&&t.sl_cross>=0&&t.sl_cross<=1&&t.sl_y>=0&&t.sl_y<1`, body)
      );
      const dist = sign < 0 ? `${p}o${axis}+1-${p}l${axis}` : `${p}l${axis}-${p}o${axis}`;
      const bands = list(3, (i) => {
        const block = 4 + (i - 1) * (x ? 3 : 1), band = w + "v" + i + "_";
        return `t.sl_show=${p}h${block}==${p}h4&&${p}h${block - step}<${p}h4;${band}0=t.sl_show?${p}h4-${p}ly:0;${band}1=0;${band}2=t.sl_show?${p}h4+1-${p}ly:0;`;
      }).join("");
      exits.push(when(`${p}h${4 - step}<${p}h4`, `t.sl_dist=${dist};` + when(`t.sl_dist<${limit}`, intersect(
        "-t.sl_dist",
        p + "h4",
        `${w}gap=-t.sl_dist;${w}slice=4;${w}level=math.floor(0.5+${steps}*(1-t.sl_dist/${limit}));` + bands
      ))));
      const outside = `${p}h${4 + step}==${p}h4+1&&${p}top${4 + step}==${p}h${4 + step}`;
      let edges = "";
      for (const s of [-1, 1]) {
        const q = s < 0 ? 0 : 2, offset = s * (x ? 3 : 1), other = (x ? 2 : 0) + (s < 0 ? 1 : 0);
        const open = `${p}top${4 + step + offset}<t.sl_top&&${p}top${4 + offset}<t.sl_top`;
        edges += when(
          `(t.sl_inner?${p}h${4 + offset}<t.sl_top:(${open}))&&${p}w${other}_level==0&&${p}${a}o${s < 0 ? 0 : 7}`,
          `${w}fold${q}=1;${w}edge${q}=${s < 0 ? 0 : 1}-t.sl_u;` + list(3, (j) => `${w}v${q}_${j}=${w}v1_${j};`).join("")
        );
      }
      const cut = (low) => [0, 1, 2, 3].reduce((expr, n) => {
        const i = low ? n : 7 - n;
        return `(${p}${a}o${i}?${p}${a}e${low ? i + 1 : i}:${expr})`;
      }, p + a + (low ? "e0" : "e8"));
      const align = when(
        `${w}fold0||${w}fold2`,
        `t.sl_low=${cut(true)};t.sl_high=${cut(false)};${w}stretch=1+${inset}*(${w}fold0+${w}fold2)/(t.sl_high-t.sl_low);${w}shift=(1-${w}stretch)*t.sl_low-${inset}*${w}fold0;`
      );
      folds.push(when(
        `${w}level>0`,
        `${w}fold0=0;${w}fold2=0;${w}stretch=1;${w}shift=0;t.sl_inner=${p}depth<0;t.sl_fold=t.sl_inner;` + when(`!t.sl_inner&&${outside}`, intersect(w + "gap", p + "h" + (4 + step), "t.sl_fold=1;")) + when("t.sl_fold", `t.sl_u=${p}l${a}-${p}o${a};t.sl_top=t.sl_inner?${p}h4:${p}h${4 + step};` + edges + align)
      ));
    }
    const missing = ["z", "x"].map((a, i) => when(`${p}w${2 * i}_level>0||${p}w${2 * i + 1}_level>0`, cuts(p, a, true, true))).join("");
    add(when(`!${p}flat&&${p}hit4&&${p}ly>=${p}h4&&${p}ly<${p}h4+1`, exits.join("") + when(`${p}level==0`, missing)));
    for (const fold of folds) add(fold);
  }
  function walls(p, alias, light, add, prefix, previous) {
    const sides = [], radius = light.radius ?? 1, limit = Math.min(radius, light.height), line = light.type === "line";
    const h = (i) => p + "h" + i, top = (i) => p + "top" + i;
    const test = `!${p}flat&&${p}ly>=${h(4)}+1`;
    const extend = list(9, (i) => {
      if (i === 4) return "";
      const query = (n) => `q.relative_block_has_any_tag(${p}ox+(${i % 3 - 1}),v.sl_top+${n},${p}oz+(${Math.floor(i / 3) - 1}),${tags})`;
      return `${top(i)}=${h(i)};` + when(
        `${h(i)}==v.sl_top&&${p}depth>0`,
        when(query(1), `${top(i)}=v.sl_top+1;` + when(`${p}depth==2`, when(query(2), `${top(i)}=v.sl_top+2;`)))
      );
    }).join("");
    const reuse = previous ? `${p}ox==${previous}ox&&${p}oz==${previous}oz&&${p}depth==${previous}depth` : "";
    const lookup = previous ? `(${reuse})?{${list(9, (i) => `${top(i)}=${previous}top${i};`).join("")}}:{${top(4)}=${h(4)};${extend}};` : `${top(4)}=${h(4)};` + extend;
    add(`${p}depth=-1;` + when(test, `${p}depth=${p}ly>v.sl_top+2-${radius}?2:(${p}ly>v.sl_top+1-${radius}?1:0);` + lookup));
    add(when(`!${p}flat&&(${p}level>0||${p}depth>=0)`, cuts(p, "x", true) + cuts(p, "z", true) + `${p}free=${p}level==0||!${p}hit4||${p}ly>${h(4)}+2+${radius};`));
    for (const [index, [axis, sign]] of directions.entries()) {
      const tangent = axis === "x" ? "z" : "x", w = p + "w" + index + "_", name = alias + "_w" + index;
      const cell = (i, offset) => axis === "x" ? i * 3 + 1 + offset : 3 + i + 3 * offset;
      const gap = sign < 0 ? `${p}l${axis}-${p}o${axis}` : `1+${p}o${axis}-${p}l${axis}`;
      const cut = sign < 0 ? `4-${p}${axis}cut` : `${p}${axis}cut`;
      const spans = list(3, (i) => {
        const near = cell(i, 0), far = cell(i, sign);
        return `${w}b${i}=${top(near)}>-4?${top(near)}+1:${h(far)};${w}t${i}=${top(far)}+1;` + when(
          `${h(far)}==-4||${w}b${i}>=${w}t${i}||${w}b${i}>=${p}ly+${radius}||(${w}slice==4&&${w}t${i}<=${p}ly-${radius})`,
          `${w}t${i}=-4;${w}b${i}=-4;`
        );
      }).join("");
      const any = list(3, (i) => `${w}t${i}>-4`).join("||");
      add(`${w}level=0;` + when(`${p}depth>=0`, `${w}gap=${gap};${w}slice=${p}free?4:(${cut});` + when(`${w}gap<${limit}&&(${w}slice<4||${p}free)`, spans + when(
        any,
        `${w}level=${w}slice==4?math.floor(0.5+${steps}*(1-${w}gap/${limit})):${p}level;`
      ))));
      const band = (i, j) => `${w}v${i}_${j}`;
      add(when(`${w}level>0`, list(3, (i) => {
        const far = cell(i, sign), lo = band(i, 0), mid = band(i, 1), hi = band(i, 2);
        return `${lo}=${w}b${i}-${p}ly;${hi}=math.min(1,${w}t${i}-${p}ly);${lo}=${w}slice==4?math.max(-1,${lo}):${lo};${mid}=(${w}slice!=4&&${top(far)}==${h(far)}&&${w}t${i}<=${p}ly+${radius})?${hi}:math.clamp(0,${lo},${hi});` + when(`${w}t${i}==-4`, `${lo}=0;${mid}=0;${hi}=0;`);
      }).join("")));
      const pivot = [0, 0, 0], root = name + "_world", center = name + "_center";
      const variants = list(5, () => [{ name: root, pivot }, { name: center, parent: root, pivot }]), visibility = [];
      const origin = (a) => `(${p}${a}${a === axis ? (sign > 0 ? "+" : "-") + "(" + w + "gap-" + inset + ")" : ""})*v.sl_units`;
      const tracks = {
        [root]: { rotation: [0, "-q.body_y_rotation", 0] },
        [center]: { position: [origin("x"), p + "y*v.sl_units", "-" + origin("z")] }
      };
      const yaw = axis === "x" ? 90 * sign : sign > 0 ? 180 : 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) {
        const edge = (k) => `${p}${tangent}e${k}`;
        const outer = `${p}${tangent}o${i}`, q = i < 4 ? 0 : 2;
        const height = (k) => `(${outer}?${band(q, k)}:${band(1, k)})`;
        const span = (at, k, op) => `(${at(k + 1)}${op}${at(k)})`;
        const key = `${name}_${i}_${j}`, u = `(${span(edge, i, "+")}*0.5)`, v = span(height, j, "+") + "*0.5*v.sl_units";
        const reverse = axis === "x" ? sign < 0 : sign > 0;
        variants.forEach((bones, slice) => {
          const row = slice === 4 ? [0, 4, 8] : [4 + slice, 4 + slice, 8];
          bones.push({ name: key, parent: center, pivot, poly_mesh: quad(reverse ? 7 - i : i, row[j], row[j + 1]) });
        });
        const scale = faceScale(span(edge, i, "-"), span(height, j, "-"));
        let angle = yaw, normal = 0, along = u;
        if (line) {
          const s = q - 1, flag = w + "fold" + q, corner = w + "edge" + q, turn = `(${flag}&&${outer})`;
          const direction = (axis === "x" ? 1 : -1) * sign * s;
          angle = `${turn}?${yaw - 90 * direction}:${yaw}`;
          normal = `${turn}?(${u}-${corner})*(${direction})*v.sl_units:0`;
          along = `(${outer}?(${flag}?${corner}+(${s * inset}):${u}):(${u}*${w}stretch+${w}shift))`;
          scale[0] += `*(${outer}?1:${w}stretch)`;
        }
        const position = axis === "x" ? [normal, v, `-${along}*v.sl_units`] : [`${along}*v.sl_units`, v, normal];
        tracks[key] = { rotation: [0, angle, 0], position, scale };
        visibility.push({ [key]: `${height(j + 1)}>${height(j)}` });
      }
      sides.push({ alias: name, bones: variants[0], variants, slice: w + "slice", tracks, visibility, level: w + "level", visible: `${prefix}ok&&${w}level>0` });
    }
    if (line) lineWalls(p, prefix, light, limit, add);
    return sides;
  }
  function runtime(id, lights, item, { sides = true } = {}) {
    const pre = owner(!!item), grids = [], markers = [], switches = ["v.sl_enabled=1;"];
    let sample = "";
    lights.forEach((light, i) => {
      const prefix = `v.sl_l${i}_`, ok = prefix + "ok";
      switches.push(`${prefix}enabled=1;`);
      let rotate = "";
      for (const key of positions(light)) {
        const name = `${id}_l${i}_${key}`, r = prefix + "raw" + key, s = prefix + key;
        markers.push({ name, parent: light.parent, pivot: [-light[key][0], light[key][1], light[key][2]] });
        sample += `t.sl_${key}=q.bone_orientation_trs('${name}');` + axes.map((a) => `${r}${a}=t.sl_${key}.t.${a};`).join("");
        rotate += `${s}x=(v.sl_cos*${r}x+v.sl_sin*${r}z)/v.sl_units;${s}y=${r}y/v.sl_units;${s}z=(v.sl_sin*${r}x-v.sl_cos*${r}z)/v.sl_units;`;
      }
      const valid2 = light.type === "point" ? "1" : "(" + axes.map((a) => `math.abs(${prefix}rawa${a}-${prefix}rawb${a})`).join("+") + ")>0.00001";
      pre.push(`${ok}=v.sl_active&&${prefix}enabled&&v.sl_stamp>=0&&q.life_time>=v.sl_stamp&&q.life_time-v.sl_stamp<0.25&&${valid2};` + when(ok, rotate));
      let previous;
      for (let k = 0; k < count(light); k++) {
        const alias = `${id}_g${grids.length}`, p = `v.sl_g${grids.length}_`, fraction = (k + 0.5) / count(light);
        const at = (a) => light.type === "point" ? `${prefix}a${a}` : `math.lerp(${prefix}a${a},${prefix}b${a},${+fraction.toFixed(7)})`;
        const add = (body) => pre.push(when(ok, body));
        add(axes.map((a) => `${p}${a}=${at(a)};`).join("") + ["x", "z"].map((a) => `${p}l${a}=v.sl_${a}-v.sl_f${a}-v.sl_shift_${a}+${p}${a};${p}o${a}=math.floor(${p}l${a});`).join(""));
        for (let j = 0; j < 9; j++) add(column(p, j, previous));
        add(`${p}flat=${list(9, (j) => j === 4 ? "" : `${p}h${j}==${p}h4`).filter(Boolean).join("&&")};${p}ly=${p}y+v.sl_y-v.sl_fy-v.sl_lift-v.sl_shift_y;`);
        const fallback = list(9, (n) => p + "h" + n).reduce((a, b) => `math.max(${a},${b})`);
        add(`t.sl_h=${p}hit4?${p}h4:${fallback};t.sl_gap=${p}ly-t.sl_h-1;t.sl_gain=math.clamp(1-math.abs(t.sl_gap)/${light.height},0,1)*math.clamp(1+t.sl_gap*1.6,0,1);${p}level=t.sl_h>-4?math.floor(0.5+${steps}*t.sl_gain):0;`);
        if (!sides) add(when(`!${p}flat&&${p}level>0`, cuts(p, "x") + cuts(p, "z")));
        const level = p + "level", visible = `${ok}&&${level}>0`;
        const floor = { alias, ...grid(alias, p), level, visible: visible + "&&!" + p + "flat" };
        const flat = { alias: alias + "_flat", ...grid(alias + "_flat", p, true), level, visible: visible + "&&" + p + "flat" };
        const vertical = sides ? walls(p, alias, light, add, prefix, previous) : [];
        grids.push({ light: i, level, visible, layers: [floor, flat, ...vertical] });
        previous = p;
      }
    });
    const capture = when("v.sl_active&&v.sl_warm>=0.1&&q.life_time!=v.sl_stamp", sample + "v.sl_stamp=q.life_time;");
    switches.push(`v.sl_active=v.sl_enabled&&!q.is_in_ui&&!(v.is_paperdoll??0)${item ? "&&!(c.is_first_person??0)" : ""};`);
    const reset = when("!v.sl_active", "v.sl_ready=0;v.sl_stamp=-1;v.sl_warm=0;");
    const all = new Set((switches.join("") + reset + pre.join("") + capture).match(/v\.sl_\w+/g));
    const initialize = [...all].map((name) => `${name}=${name === "v.sl_stamp" ? -1 : 0};`);
    const obj = {
      grids,
      pre,
      initialize,
      switches,
      reset,
      capture: { initial_state: "default", states: { default: { transitions: [{ scripts: capture + "return 0;" }] }, scripts: {} } }
    };
    const scoped = JSON.parse(JSON.stringify(obj).replace(/\b([vt])\.sl_/g, `$1.${id}_`));
    const equipped = item ? `q.is_attached&&c.item_slot=='main_hand'&&q.is_item_name_any('slot.weapon.mainhand','${item}')` : void 0;
    const setup = equipped ? [`${equipped}?{${scoped.switches.join("")}}:{v.${id}_active=0;};`] : scoped.switches;
    return {
      markers,
      grids: scoped.grids,
      equipped,
      pre: [...setup, scoped.reset, ...scoped.pre],
      header: setup.length + 1,
      initialize: scoped.initialize,
      capture: scoped.capture
    };
  }
  function schedule(id, r, reference = false) {
    if (reference) return { initialize: r.initialize, pre: r.pre, compute: [] };
    const prefix = "v." + id + "_";
    const pre = r.pre.slice(0, r.header);
    const early = new Set(["active", "ready", "warm", "stamp", "enabled"].map((key) => prefix + key));
    for (const s of pre) for (const [, name] of s.matchAll(/(v\.\w+)=/g)) early.add(name);
    for (const grid2 of r.grids.flatMap((g) => g.layers)) {
      early.add(grid2.level);
      early.add(grid2.visible.split("&&")[0]);
    }
    const front = [], deferred = [];
    for (const assignment of r.initialize) {
      (early.has(assignment.split("=")[0]) ? front : deferred).push(assignment);
    }
    const boot = prefix + "boot";
    const initialize = [front.join("") + boot + "=0;"];
    const statements = [when("!" + boot, deferred.join("") + boot + "=1;"), ...r.pre.slice(r.header)];
    let source = "";
    const compute = [];
    function flush() {
      compute.push(when(prefix + "active", source) + "return 0;");
      source = "";
    }
    for (const stmt of statements) {
      if (source.length + stmt.length > 48e3 && source) flush();
      if (stmt.length > 48e3) throw Error("单段光照计算过长，请减少采样点。");
      source += stmt;
    }
    if (source) flush();
    return { initialize, pre, compute };
  }

  // src/export.js
  function options(input) {
    const result = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, String(v).trim()]));
    result.file = (result.file ?? "").replace(/\.zip$/i, "");
    if (!result.file || /[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(result.file) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(result.file))
      throw Error("ZIP 文件名无效。");
    if (!["attachable", "entity"].includes(result.kind)) throw Error("请选择实体或附着物。");
    if (!/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(result.target)) throw Error("请输入目标标识符，例如 minecraft:echo_shard。");
    if (!/^[a-z][a-z0-9_]*$/i.test(result.alias ?? "")) throw Error("请输入模型别名，例如 default。");
    if (!/^controller\.render\.[a-z0-9_.-]+$/i.test(result.renderer)) throw Error("请输入已有的渲染控制器标识符。");
    if (result.kind === "entity" && result.target === "minecraft:player") throw Error("当前只支持普通实体。手持物品请选择附着物。");
    return result;
  }
  function stableId(text) {
    let hash = 2166136261;
    for (const c of text) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    return "sl_" + (hash >>> 0).toString(36);
  }
  function generate(input, geometry, groups, config, { reference = false, sides = true } = {}) {
    const opt = options(input), item = opt.kind === "attachable";
    const projection = projections[opt.kind];
    validate(config.lights, groups);
    const source = geometry?.description?.identifier;
    if (!source?.startsWith("geometry.") || !geometry.bones?.length) throw Error("当前模型没有可导出的骨骼。");
    const id = stableId([opt.kind, opt.target, source].join("|"));
    const lights = enabled(config.lights).map((l) => {
      const parent = groups.find((g) => g.uuid === l.bone).name;
      const matches = geometry.bones.filter((b) => b.name === parent).length;
      if (matches > 1 || groups.filter((g) => g.name === parent).length > 1)
        throw Error(`“${l.name}”绑定的骨骼“${parent}”与其他骨骼重名。`);
      if (!matches) throw Error(`“${l.name}”绑定的骨骼“${parent}”未导出。`);
      return { ...l, parent };
    });
    const r = runtime(id, lights, item ? opt.target : null, { sides }), file = `simple_light_${id.slice(3)}`, files = {};
    const plan = schedule(id, r, reference);
    const write = (path, value) => {
      files[path] = strToU8(JSON.stringify(value, null, 2) + "\n");
    };
    const patch = (path, value) => write("merge/" + path, value);
    const asset = (path, value) => write("RP/" + path, value);
    const capture = `controller.animation.${id}.capture`, mat = `${id}_light`;
    const d = {
      identifier: opt.target,
      queryable_geometry: opt.alias,
      materials: { [mat]: mat },
      textures: {},
      geometry: {},
      animations: {},
      scripts: { initialize: plan.initialize, pre_animation: plan.pre, animate: [] },
      render_controllers: []
    };
    const maps = /* @__PURE__ */ new Map();
    const shades = lights.map((l) => {
      const key = [l.color, l.radius, l.brightness, l.type, l.type === "line" ? l.samples : 1].join("/");
      if (!maps.has(key)) {
        const n = maps.size;
        maps.set(key, Array.from({ length: steps + 1 }, (_, level) => {
          const alias = `${id}_t${n}_${level}`, path = `textures/simple_light/${id}/t${n}_${level}`;
          d.textures[alias] = path;
          files[`RP/${path}.png`] = projection.texture(l, level);
          return "Texture." + alias;
        }));
      }
      return maps.get(key);
    });
    const models = [], controllers = {}, animations = {}, animationControllers = { [capture]: r.capture };
    const active = item ? `(v.${id}_active??0)` : `v.${id}_active`;
    plan.compute.forEach((source2, i) => {
      const alias = `${id}_compute${i}`;
      d.animations[alias] = `animation.${alias}`;
      animations[d.animations[alias]] = { loop: true, animation_length: 1, anim_time_update: source2 };
      d.scripts.animate.push({ [alias]: active });
    });
    for (const sample of r.grids) for (const g of sample.layers) {
      const alias = g.alias, rc = `controller.render.${alias}`, array = `array.${alias}`;
      const geometries = (g.variants ?? [g.bones]).map((bones, i) => {
        const key = i ? id + "_s" + models.length : alias;
        d.geometry[key] = `geometry.${key}`;
        models.push({ description: {
          identifier: d.geometry[key],
          texture_width: size,
          texture_height: size,
          visible_bounds_width: 16,
          visible_bounds_height: 12,
          visible_bounds_offset: [0, 1, 0]
        }, bones });
        return "Geometry." + key;
      });
      d.animations[alias] = `animation.${alias}`;
      const visible = `${active}&&${g.visible}`;
      d.scripts.animate.push({ [alias]: visible });
      d.render_controllers.push({ [rc]: item ? `${r.equipped}?${visible}:0` : visible });
      const arrays = { textures: { [array]: shades[sample.light] } };
      if (g.slice) arrays.geometries = { [array + "_geo"]: geometries };
      controllers[rc] = {
        geometry: g.slice ? `${array}_geo[${g.slice}]` : geometries[0],
        materials: [{ "*": `Material.${mat}` }],
        arrays,
        textures: [`${array}[${g.level}]`],
        uv_anim: projection.uv_anim,
        ignore_lighting: true,
        rebuild_animation_matrices: true
      };
      if (g.visibility.length) controllers[rc].part_visibility = g.visibility;
      animations[d.animations[alias]] = { loop: true, bones: g.tracks };
    }
    d.animations[id + "_capture"] = capture;
    d.scripts.animate.push({ [id + "_capture"]: active });
    if (item) {
      const main = `controller.animation.${id}.main`, alias = id + "_main";
      d.animations[alias] = main;
      animationControllers[main] = { initial_state: "default", states: { default: { animations: d.scripts.animate } } };
      d.scripts.animate = [{ [alias]: r.equipped }];
    }
    const descPath = `${item ? "attachables" : "entity"}/${file}.${opt.kind}.json`;
    const geoPath = `models/entity/${file}.geo.json`, rcPath = `render_controllers/${file}.render_controllers.json`;
    const occupied = new Set(geometry.bones.map((b) => b.name));
    const reused = r.markers.filter((b) => occupied.has(b.name));
    if (reused.length) throw Error(`模型已经包含“${reused[0].name}”。请使用添加采样骨骼前的模型导出。`);
    patch(descPath, { [item ? "minecraft:attachable" : "minecraft:client_entity"]: { description: d } });
    patch(geoPath, { "minecraft:geometry": [{ description: { identifier: source }, bones: r.markers }] });
    patch(rcPath, { render_controllers: { [opt.renderer]: { rebuild_animation_matrices: true } } });
    patch("materials/entity.material", { materials: { [`${mat}:${projection.parent}`]: projection.material } });
    asset(geoPath, { format_version: "1.12.0", "minecraft:geometry": models });
    asset(rcPath, { format_version: "1.20.0", render_controllers: controllers });
    asset(`animations/${file}.animation.json`, { format_version: "1.10.0", animations });
    asset(`animation_controllers/${file}.json`, { format_version: "1.10.0", animation_controllers: animationControllers });
    files["README.md"] = strToU8(export_readme_default);
    const stats = {
      lights: lights.length,
      markers: r.markers.length,
      samples: r.grids.length,
      tiles: models.reduce((n, g) => n + g.bones.filter((b) => b.poly_mesh).length, 0),
      mergeBytes: files["merge/" + descPath].length,
      textures: maps.size * (steps + 1),
      bytes: Object.values(files).reduce((sum, b) => sum + b.byteLength, 0)
    };
    return { files, stats, id };
  }
  var archive = (files) => zipSync(files, { level: 6 });

  // src/ui/dialog.js
  var remembered = /* @__PURE__ */ new WeakMap();
  var error = (e) => Blockbench.showMessageBox({ title: "导出光照资源包", icon: "error", message: e.message || String(e) });
  function exportDialog(c) {
    const project = Project;
    try {
      validate(c.config.lights, Group.all);
    } catch (e) {
      return error(e);
    }
    const base = (Project.name || Project.model_identifier || "simple").replace(/[<>:"/\\|?*]/g, "_");
    const last = remembered.get(project) ?? { kind: "attachable", target: "", alias: "default", renderer: "controller.render.default", file: base + "_light" };
    const compile = (values) => {
      const opt = options(values);
      const geo = Codecs.bedrock.compile({ raw: true })["minecraft:geometry"][0];
      return { opt, ...generate(opt, geo, Group.all, c.config) };
    };
    let timer;
    const size2 = document.createElement("div");
    size2.className = "sl-size";
    size2.innerHTML = '<span>输出文件大小</span><span class="sl-bytes">-</span>';
    const dialog = new Dialog({
      id: "simple_light_export_dialog",
      title: "导出光照资源包",
      icon: "archive",
      width: 540,
      buttons: ["导出", "取消"],
      confirmIndex: 0,
      cancelIndex: 1,
      form: {
        kind: { label: "目标类型", type: "select", options: { attachable: "附着物", entity: "实体" }, value: last.kind },
        target: { label: "目标标识符", type: "text", value: last.target, placeholder: "minecraft:echo_shard" },
        alias: { label: "模型别名", type: "text", value: last.alias, placeholder: "default" },
        renderer: { label: "渲染控制器", type: "text", value: last.renderer, placeholder: "controller.render.default" },
        file: { label: "文件名", type: "text", value: last.file }
      },
      lines: [size2],
      onFormChange(values) {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const label = document.querySelector("#simple_light_export_dialog .sl-bytes");
          if (!label || project !== Project) return;
          try {
            label.textContent = (compile(values).stats.bytes / 1e6).toFixed(2) + " MB";
          } catch {
            label.textContent = "-";
          }
        }, 180);
      },
      onConfirm(values) {
        clearTimeout(timer);
        try {
          if (project !== Project) throw Error("项目已切换，请重新打开导出窗口。");
          const { opt, files } = compile(values);
          remembered.set(project, opt);
          Blockbench.export({
            resource_id: "simple_light",
            type: "光照资源包",
            extensions: ["zip"],
            name: opt.file,
            savetype: "buffer",
            content: archive(files)
          });
        } catch (e) {
          error(e);
          return false;
        }
      },
      onCancel() {
        clearTimeout(timer);
      }
    });
    dialog.show();
    dialog.onFormChange(last);
  }

  // src/ui/panels.js
  var panel = (id, name, icon, slot, component) => new Panel("simple_light_" + id, {
    name,
    icon,
    resizable: true,
    growable: true,
    condition: { modes: ["simple_light"] },
    default_position: { slot, float_position: [0, 0], float_size: [300, 470], height: 470 },
    component
  });
  function panels(c) {
    const data = () => ({ s: c.state, limit: MAX_SAMPLES, roles });
    const computed = {
      light() {
        return this.s.config.lights[this.s.selected];
      },
      hasBones() {
        return !!Object.keys(this.s.bones).length;
      }
    };
    const list2 = panel("list", "光源", "lightbulb", "left_bar", {
      data,
      computed,
      methods: {
        select: (i, end) => c.select(i, end),
        toggle: (i) => c.toggle(i),
        add: (type) => c.add(type),
        duplicate: () => c.duplicate(),
        remove: () => c.remove(),
        save: () => exportDialog(c)
      },
      template: `<div class="sl-list">
      <div class="sl-bar">
        <div class="tool sl-add-point" title="添加点光源" @click="add('point')"><i class="material-icons">lightbulb</i></div>
        <div class="tool sl-add-line" title="添加线形光源" @click="add('line')"><i class="material-icons">linear_scale</i></div>
        <div class="tool sl-copy" title="复制光源" :class="{disabled:!light}" @click="light && duplicate()"><i class="material-icons">content_copy</i></div>
        <div class="tool sl-delete" title="删除光源" :class="{disabled:!light}" @click="light && remove()"><i class="material-icons">delete</i></div>
        <div class="tool sl-export" title="导出..." @click="save"><i class="material-icons">archive</i></div>
      </div>
      <label v-if="hasBones" class="sl-field sl-bind" title="新光源绑定的骨骼"><span>添加到</span><select-input :options="s.bones" :value="s.bind" @input="s.bind=$event"></select-input></label>
      <p v-if="!light" class="sl-note">{{hasBones?'选择骨骼后添加点光源或线形光源':'当前模型没有骨骼'}}</p>
      <ul v-else class="sl-tree">
        <li v-for="(l,i) in s.config.lights" :key="i">
          <div class="sl-row" :class="{selected:i===s.selected,off:!l.enabled}" :title="roles[l.type]" @click="select(i)">
            <i class="material-icons" :style="{color:l.color}">{{l.type==='point'?'lightbulb':'linear_scale'}}</i>
            <span>{{l.name}}</span>
            <i v-if="!s.bones[l.bone]" class="material-icons sl-warning" title="找不到绑定的骨骼">warning</i>
            <i class="material-icons sl-toggle" :title="l.enabled?'关闭光源，不参与预览和导出':'启用光源'" @click.stop="toggle(i)">{{l.enabled?'visibility':'visibility_off'}}</i>
          </div>
          <template v-if="i===s.selected && l.type==='line'">
            <div class="sl-row sl-endpoint" v-for="end in ['a','b']" :key="end" :class="{current:s.end===end}" @click="select(i,end)">
              <i class="material-icons">{{s.end===end?'radio_button_checked':'radio_button_unchecked'}}</i>{{end==='a'?'起点':'终点'}}
            </div>
          </template>
        </li>
      </ul>
    </div>`
    });
    const properties = panel("properties", "光源属性", "tune", "right_bar", {
      data,
      computed,
      components: { "sl-field": Field, "sl-vector": Vector },
      methods: {
        set: (key, v) => c.change(key, v),
        preview: (key, v) => c.change(key, v, true),
        cancel: () => c.refresh(),
        select: (end) => c.select(c.state.selected, end),
        floor: () => c.preview.update(),
        rename(e) {
          const n = e.target.value.trim();
          if (n) this.set("name", n);
          else e.target.value = this.light.name;
        },
        hex(e) {
          const color = "#" + e.target.value.trim().replace(/^#/, "");
          if (/^#[0-9a-f]{6}$/i.test(color)) this.set("color", color.toLowerCase());
          else {
            e.target.value = this.light.color;
            Blockbench.showQuickMessage("请输入六位色值，例如 #ff3020。");
          }
        }
      },
      template: `<div class="sl-properties">
      <template v-if="light">
        <label class="sl-field"><span>名称</span><input class="dark_bordered focusable_input sl-name" :value="light.name" @change="rename"></label>
        <label class="sl-field"><span>骨骼</span><select-input :options="s.bones" :value="light.bone" @input="set('bone',$event)"></select-input></label>
        <p class="sl-note sl-warning" v-if="!s.bones[light.bone]">找不到绑定的骨骼</p>
        <sl-vector v-for="k in (light.type==='line'?['a','b']:['a'])" :key="s.selected+'_'+k"
          :class="{'sl-current':light.type==='line' && s.end===k}" @mousedown.native="s.end!==k && select(k)"
          :label="light.type==='point'?'位置':k==='a'?'起点':'终点'" :value="light[k]" :step=".25"
          @preview="preview(k,$event)" @change="set(k,$event)" @cancel="cancel"></sl-vector>
        <section>
          <div class="sl-field"><span>颜色</span><div class="sl-color">
            <input type="color" title="选择颜色" :value="light.color" @input="preview('color',$event.target.value)" @change="set('color',$event.target.value)">
            <input class="dark_bordered focusable_input sl-hex" :value="light.color" @change="hex" spellcheck="false">
          </div></div>
          <sl-field label="亮度" :value="light.brightness" :min="0" :max="2" :step=".05" @preview="preview('brightness',$event)" @change="set('brightness',$event)" @cancel="cancel"></sl-field>
          <sl-field label="半径（格）" tip="单个采样点的光斑半径" :value="light.radius" :min=".25" :max="1" :step=".05" @preview="preview('radius',$event)" @change="set('radius',$event)" @cancel="cancel"></sl-field>
          <sl-field label="最大高度（格）" tip="光源离地越远，光斑越暗，达到这个高度时消失" :value="light.height" :min=".1" :max="5" :step=".1" @preview="preview('height',$event)" @change="set('height',$event)" @cancel="cancel"></sl-field>
          <sl-field v-if="light.type==='line'" label="采样点" tip="采样点越多，光斑衔接越平滑" :value="light.samples" :min="2" :max="limit" :step="1" @preview="preview('samples',$event)" @change="set('samples',$event)" @cancel="cancel"></sl-field>
        </section>
        <section>
          <label class="sl-check"><input type="checkbox" v-model="s.floor" @change="floor">预览地面</label>
          <sl-field v-if="s.floor" label="地面 Y" tip="预览地面在模型坐标系中的高度" :value="s.config.ground" :step=".5" @preview="preview('ground',$event)" @change="set('ground',$event)" @cancel="cancel"></sl-field>
        </section>
      </template>
    </div>`
    });
    return [list2, properties];
  }
  var styles = `
.sl-size {display:flex;justify-content:space-between;margin:8px 0 0;color:var(--color-subtle_text)}
#panel_simple_light_list, #panel_simple_light_properties {overflow-y:auto;overflow-x:hidden;min-height:0}
#panel_simple_light_list > .panel_vue_wrapper, #panel_simple_light_properties > .panel_vue_wrapper {flex:0 0 auto;overflow:visible}
.sl-bar,.sl-row,.sl-check,.sl-color,.sl-vector > div:last-child {display:flex;align-items:center;gap:5px}
.sl-bar {padding:2px 6px;gap:2px;border-bottom:1px solid var(--color-border)}
.sl-bar .tool {width:28px;height:28px;display:flex;align-items:center;justify-content:center;cursor:pointer;border-radius:3px}
.sl-bar .disabled {opacity:.4}
.sl-bar .tool:hover,.sl-row:hover {background:var(--color-button)}
.sl-bar .sl-export {margin-left:auto}
.sl-tree {list-style:none;padding:2px 0;margin:0}
.sl-row {padding:0 9px;height:28px;gap:7px;cursor:pointer}
.sl-row.selected {background:var(--color-selected)}
.sl-row.off {opacity:.6}
.sl-row span {flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sl-row .sl-toggle {font-size:17px;padding:3px}
.sl-endpoint {padding-left:34px;color:var(--color-subtle_text);height:25px}
.sl-endpoint i {font-size:14px}
.sl-endpoint.current {color:var(--color-accent)}
.sl-note {padding:7px 10px;margin:0;line-height:1.55;color:var(--color-subtle_text);white-space:normal}
.sl-warning {color:var(--color-warning)}
.sl-properties {padding:3px 10px 8px}
.sl-properties .sl-note {padding:5px 0}
.sl-properties section {border-top:1px solid var(--color-border);margin:10px 0 0;padding-top:6px}
.sl-check {cursor:pointer;min-height:24px}
.sl-field {display:grid;grid-template-columns:minmax(70px,42%) minmax(0,1fr);align-items:center;gap:6px;min-height:24px;margin:5px 0}
.sl-list .sl-bind {margin:6px 10px;grid-template-columns:auto minmax(0,1fr);gap:12px}
.sl-field .bb-select,.sl-field input {min-width:0;width:100%;height:24px;line-height:24px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sl-color input[type=color] {width:29px;flex:none;padding:0;border:0;cursor:pointer;background:transparent}
.sl-vector {margin:7px 0}
.sl-vector-label {margin-bottom:3px;color:var(--color-subtle_text);cursor:pointer}
.sl-current .sl-vector-label {color:var(--color-accent)}
.sl-number-input {display:flex;flex:1;min-width:0}
.sl-number-input .nslide_tool,.sl-number-input .nslide {width:100%;min-width:0;margin:0;height:24px;line-height:24px;text-align:center}
`;

  // src/index.js
  var dispose;
  Plugin.register("simple_light", {
    title: "Simple Light",
    author: "MCSCPCB",
    icon: "lightbulb",
    version: "0.1.0",
    min_version: "5.0.0",
    variant: "both",
    description: "为基岩版实体和附着物添加光照",
    tags: ["Minecraft: Bedrock Edition", "Animation"],
    onload() {
      const property = new Property(ModelProject, "object", "simple_light", {
        default: {},
        exposed: false,
        merge(p, data) {
          if (valid(data.simple_light)) p.simple_light = copy(data.simple_light);
        }
      });
      const c = new Controller();
      const mode = new Mode("simple_light", {
        name: "光照",
        icon: "lightbulb",
        default_tool: "simple_light_move",
        selectElements: false,
        condition: () => Format?.id === "bedrock",
        onSelect: () => c.enter(),
        onUnselect: () => c.leave()
      });
      const tool = new Tool("simple_light_move", {
        name: "移动光源",
        description: "移动点光源或线形光源的端点",
        icon: "icon-gizmo",
        category: "tools",
        modes: ["simple_light"],
        selectElements: false,
        transformerMode: "hidden"
      });
      while (Toolbars.tools.children.some((x) => x.id === tool.id)) Toolbars.tools.remove(tool.id);
      Toolbars.tools.add(tool, 0);
      const save = new Action("simple_light_export", {
        name: "导出光照资源包...",
        icon: "lightbulb",
        category: "file",
        condition: () => Format?.id === "bedrock" && !!Project,
        click: () => exportDialog(c)
      });
      MenuBar.addAction(save, "file.export");
      const ui = panels(c), css = Blockbench.addCSS(styles);
      Modes.vue?.$forceUpdate();
      const listeners = [];
      function on(event, cb, target = Blockbench) {
        target.on(event, cb);
        listeners.push(() => target.removeListener(event, cb));
      }
      const refresh = () => c.refresh();
      on("select_project", refresh);
      on("select_mode", refresh);
      on("select_no_project", () => c.leave());
      on("unselect_project", () => c.leave());
      on("create_undo_save", ({ save: save2, aspects }) => {
        if (aspects.simple_light) save2.simple_light = copy(Project.simple_light ?? {});
      });
      on("load_undo_save", ({ save: save2 }) => {
        if (save2.simple_light) Project.simple_light = copy(save2.simple_light);
        refresh();
      });
      on("finished_edit", ({ aspects }) => {
        if (c.active() && !aspects?.simple_light) refresh();
      });
      on("save_project", ({ model }) => {
        if (valid(Project.simple_light)) model.simple_light = copy(Project.simple_light);
        else delete model.simple_light;
      });
      on("parsed", refresh, Codecs.project);
      refresh();
      dispose = () => {
        listeners.forEach((off) => off());
        if (Modes.selected === mode) Modes.options.edit.select();
        c.leave();
        Toolbars.tools.remove(tool);
        tool.delete();
        save.delete();
        for (const panel2 of ui) {
          panel2.vue?.$destroy();
          panel2.delete();
        }
        css.delete();
        mode.delete();
        property.delete();
        const i = Keybinds.actions.indexOf(mode);
        if (i >= 0) Keybinds.actions.splice(i, 1);
        Modes.vue?.$forceUpdate();
        updateInterfacePanels();
      };
    },
    onunload() {
      dispose?.();
      dispose = null;
    }
  });
})();
/*! Three.js TransformControls r129 (MIT). Copyright 2010-2021 three.js authors. */
