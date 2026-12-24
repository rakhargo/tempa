#![no_std]

use soroban_sdk::{contract, contractevent, contractimpl, symbol_short, Env, Symbol};

const PRICE: Symbol = symbol_short!("price");

#[contract]
pub struct PriceFeed;

#[contractevent(data_format = "single-value")]
pub struct Quote {
    pub price: u32,
}

#[contractimpl]
impl PriceFeed {
    pub fn get_price(env: Env) -> u32 {
        env.storage()
            .persistent()
            .get(&PRICE)
            .expect("price not initialized")
    }

    // Deliberately unrestricted so either local test actor can update or reset the fixture.
    pub fn set_price(env: Env, value: u32) {
        env.storage().persistent().set(&PRICE, &value);
    }

    pub fn quote(env: Env) -> u32 {
        let price = Self::get_price(env.clone());
        Quote { price }.publish(&env);
        price
    }
}
