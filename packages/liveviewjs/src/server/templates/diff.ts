import type { Parts } from "./htmlSafeString";

// returns a Parts tree that only contains the differences between
// the oldParts tree and the newParts tree
export function deepDiff(oldParts: Parts, newParts: Parts): Parts {
  let diff: Parts = {};

  // Stream comprehensions always emit their mutation delta (and omit `s` once sent)
  if (Array.isArray(newParts.stream)) {
    const out: Parts = { d: newParts.d, stream: newParts.stream };
    if (
      Array.isArray(newParts.s) &&
      (!Array.isArray(oldParts.s) || diffArrays(oldParts.s as unknown[], newParts.s as unknown[]))
    ) {
      out.s = newParts.s;
    }
    return out;
  }

  // ok to use JSON stringify here since Parts is ordered
  if (JSON.stringify(oldParts) === JSON.stringify(newParts)) {
    // same parts so no diff thus return empty diff
    return diff;
  }

  // If the key count or key set differs between oldParts and newParts (e.g.
  // different dynamic slot count, or switching between a comprehension `{ d, s }`
  // and a regular template `{ 0, s }`), emit the full newParts tree.
  const oldKeys = Object.keys(oldParts);
  const newKeys = Object.keys(newParts);
  if (oldKeys.length !== newKeys.length || newKeys.some((k) => !(k in oldParts))) {
    // Switching from a comprehension with explicit `s` to a LiveComponent array `{ d }`
    // (which has implicit `s: ["", ""]`) must send `s: ["", ""]` so the client replaces old `s`.
    if (Array.isArray(newParts.d) && newParts.s === undefined && Array.isArray(oldParts.s)) {
      return { ...newParts, s: ["", ""] };
    }
    diff = newParts;
    return diff;
  }

  // if JSON.strigifys are different then iterate through keys
  for (let i = 0; i < newKeys.length; i++) {
    const key = newKeys[i];

    // the final message to client can also contain keys of 't' and 'e'
    // but these are added after the diff is calculated and represent
    // the title and event parts of the phx reply message.  they will not
    // be present in the Parts tree.

    if (key === "s") {
      // key of 's' should always be a statics array
      const oldStatics = oldParts[key];
      const newStatics = newParts[key];
      if (
        !Array.isArray(oldStatics) ||
        !Array.isArray(newStatics) ||
        oldStatics.length !== newStatics.length ||
        diffArrays(oldStatics, newStatics)
      ) {
        // In Phoenix LiveView 1.2.x, any node carrying `s` is treated as a new
        // fingerprint and replaces the previous node wholesale on the client,
        // so all dynamics must be included whenever `s` changes.
        diff = newParts;
        break;
      }
    } else if (key === "d") {
      // key of 'd' should always be an array of Parts
      const oldD = oldParts[key];
      const newD = newParts[key];
      if (!Array.isArray(oldD) || !Array.isArray(newD)) {
        diff = newParts;
        break;
      }
      if (diffArrays(oldD, newD)) {
        diff[key] = newD;
      }
    } else if (oldParts[key] !== undefined) {
      // if oldParts[key] is present it can only be a string or Parts object
      // check if string and diff it
      if (typeof newParts[key] === "string" && typeof oldParts[key] === "string") {
        if (newParts[key] !== oldParts[key]) {
          diff[key] = newParts[key];
        }
      }
      // if both are numbers they are references to `LiveComponents`
      else if (typeof newParts[key] === "number" && typeof oldParts[key] === "number") {
        if (newParts[key] !== oldParts[key]) {
          diff[key] = newParts[key];
        }
      }
      // since both aren't strings, check if they are Parts objects
      else if (typeof newParts[key] === "object" && typeof oldParts[key] === "object") {
        // check children for diffs
        const oldPart = oldParts[key] as Parts;
        const newPart = newParts[key] as Parts;
        // diff based on object type
        if (typeof newPart === "object" && typeof oldPart === "object") {
          const maybeDiff = deepDiff(oldPart, newPart);
          // keep if any keys are different
          if (Object.keys(maybeDiff).length > 0) {
            diff[key] = maybeDiff;
          }
        }
      }
      // both aren't strings, Parts, or numbers so they must be different
      // types.  in that case, keep the newParts.
      else {
        diff[key] = newParts[key];
      }
    } else {
      // newParts has new key so add that diff
      diff[key] = newParts[key];
    }
  }
  return diff;
}

export function diffArrays(oldArray: unknown[], newArray: unknown[]): boolean {
  if (oldArray.length !== newArray.length) {
    return true;
  }
  for (let i = 0; i < newArray.length; i++) {
    const newPart = newArray[i];
    const oldPart = oldArray[i];
    // parts are both strings
    if (typeof newPart === "string" && typeof oldPart === "string") {
      if (newPart !== oldPart) {
        return true;
      }
    }
    // parts are both numbers
    else if (typeof newPart === "number" && typeof oldPart === "number") {
      if (newPart !== oldPart) {
        return true;
      }
    }
    // parts are both non-null objects (potentially arrays or not)
    else if (typeof newPart === "object" && typeof oldPart === "object" && newPart !== null && oldPart !== null) {
      // both parts are arrays
      if (Array.isArray(newPart) && Array.isArray(oldPart)) {
        if (diffArrays(oldPart, newPart)) {
          return true;
        }
      }
      // both parts are objects
      else if (!Array.isArray(newPart) && !Array.isArray(oldPart)) {
        const maybeDiff = deepDiff(oldPart as Parts, newPart as Parts);
        // keep if any keys are different
        if (Object.keys(maybeDiff).length > 0) {
          return true;
        }
      } else {
        return true;
      }
    } else if (newPart !== oldPart) {
      return true;
    }
  }
  return false;
}

// Don't worry about test coverage for now since not used internally
// istanbul ignore next
export function diffArrays2<T extends Parts | string>(oldArray: T[], newArray: T[]): T[] {
  const diffArray: any[] = [];

  // if newArray is shorter than oldArray, then we just use the newArray
  if (oldArray.length > newArray.length) {
    return newArray;
  }

  // if newArray is longer than oldArray or same lengh, then we iterate over newArray
  // and compare each element up to oldArray.length
  const lenghtDiff = newArray.length - oldArray.length;
  for (let i = 0; i < oldArray.length; i++) {
    const newPart = newArray[i];
    const oldPart = oldArray[i];
    // parts are both strings
    if (typeof newPart === "string" && typeof oldPart === "string") {
      if (newPart !== oldPart) {
        diffArray.push(newPart);
      }
    }
    // parts are both objects (potentially arrays or not)
    else if (typeof newPart === "object" && typeof oldPart === "object") {
      // both parts are arrays
      if (Array.isArray(newPart) && Array.isArray(oldPart)) {
        const res = diffArrays2<Parts>(oldPart, newPart);
        if (res.length > 0) {
          diffArray.push(...res);
        }
      }
      // both parts are Parts
      else if (!Array.isArray(newPart) && !Array.isArray(oldPart)) {
        const maybeDiff = deepDiff(oldPart as Parts, newPart as Parts);
        // keep if any keys are different
        if (Object.keys(maybeDiff).length > 0) {
          diffArray.push(maybeDiff);
        }
      }
    }
  }

  if (lenghtDiff > 0) {
    diffArray.push(...newArray.slice(oldArray.length));
  }
  return diffArray;
}
