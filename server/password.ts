import { argon2, randomBytes, timingSafeEqual } from "node:crypto"

const prefix = "$argon2id$v=19$m=32768,t=3,p=1$"

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2("argon2id", {
      message: Buffer.from(password, "utf8"), nonce: salt, memory: 32768,
      passes: 3, parallelism: 1, tagLength: 32,
    }, (error, key) => error ? reject(error) : resolve(key))
  })
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const hash = await derive(password, salt)
  return prefix + salt.toString("base64").replace(/=+$/, "") + "$" + hash.toString("base64").replace(/=+$/, "")
}

export async function verifyPassword(password: string, encoded?: string) {
  // Unknown accounts still incur one password derivation.
  const [salt, hash] = encoded?.startsWith(prefix) ? encoded.slice(prefix.length).split("$") : []
  const actual = await derive(password, salt ? Buffer.from(salt, "base64") : randomBytes(16))
  const expected = Buffer.from(hash ?? "", "base64")
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}
