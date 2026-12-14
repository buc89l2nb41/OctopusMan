// 브라우저 저장소(localStorage)를 안전하게.
// 아이폰 Safari는 쿠키 차단 설정·일부 앱 안 브라우저에서 localStorage에 손대기만 해도
// "The operation is insecure"(SecurityError)를 던짐 → 그때는 저장 없이 이번 실행 동안만 기억
const mem = new Map()

function store() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function getItem(key) {
  try {
    const s = store()
    if (s) return s.getItem(key)
  } catch {
    // 막힘 → 아래 메모리 값
  }
  return mem.has(key) ? mem.get(key) : null
}

export function setItem(key, value) {
  mem.set(key, String(value))
  try {
    store()?.setItem(key, String(value))
  } catch {
    // 막힘·가득 참 → 메모리에만
  }
}
