//Is this device too weak for moving pictures? Then the pages show a still version
export function isWeakDevice() {
  const savesData = navigator.connection?.saveData;
  const littleMemory = navigator.deviceMemory < 3;
  //iPhones hide their real number of cores. So this rule is only for browsers that also tell us the memory
  const fewCores = "deviceMemory" in navigator && navigator.hardwareConcurrency < 4;
  return savesData || littleMemory || fewCores;
}
