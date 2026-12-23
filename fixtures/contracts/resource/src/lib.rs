#![no_std]

use soroban_sdk::{contract, contractevent, contractimpl, symbol_short, Bytes, Env, Symbol};

const PAYLOAD: Symbol = symbol_short!("payload");
const MAX_PAYLOAD_BYTES: u32 = 65_536;

#[contract]
pub struct Resource;

#[contractevent(data_format = "vec")]
pub struct TouchWrite {
    pub len: u32,
    pub head: u32,
}

#[contractimpl]
impl Resource {
    pub fn get_size(env: Env) -> u32 {
        let payload: Bytes = env
            .storage()
            .persistent()
            .get(&PAYLOAD)
            .expect("payload not initialized");
        payload.len()
    }

    // Deliberately unrestricted so either local test actor can resize the fixture entry.
    pub fn set_size(env: Env, size: u32) -> u32 {
        assert!(size <= MAX_PAYLOAD_BYTES, "payload exceeds max size");
        let chunk = [0x61u8; 1024];
        let mut payload = Bytes::new(&env);
        let mut remaining = size as usize;
        while remaining > 0 {
            let take = remaining.min(chunk.len());
            payload.extend_from_slice(&chunk[..take]);
            remaining -= take;
        }
        env.storage().persistent().set(&PAYLOAD, &payload);
        payload.len()
    }

    pub fn touch_write(env: Env) -> u32 {
        let mut payload: Bytes = env
            .storage()
            .persistent()
            .get(&PAYLOAD)
            .expect("payload not initialized");
        let next = payload.get(0).unwrap_or(0).wrapping_add(1);
        if payload.is_empty() {
            payload.push_back(next);
        } else {
            payload.set(0, next);
        }
        let len = payload.len();
        env.storage().persistent().set(&PAYLOAD, &payload);
        TouchWrite {
            len,
            head: next as u32,
        }
        .publish(&env);
        len
    }

    pub fn get_head(env: Env) -> u32 {
        let payload: Bytes = env
            .storage()
            .persistent()
            .get(&PAYLOAD)
            .expect("payload not initialized");
        payload.get(0).unwrap_or(0) as u32
    }
}
