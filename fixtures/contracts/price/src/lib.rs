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

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{
        testutils::{EnvTestConfig, Events as _},
        vec, Env, IntoVal,
    };

    fn test_env() -> Env {
        Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        })
    }

    #[test]
    fn set_get_and_quote_emit_updated_price() {
        let env = test_env();
        let id = env.register(PriceFeed, ());
        let client = PriceFeedClient::new(&env, &id);

        client.set_price(&100);
        assert_eq!(client.get_price(), 100);
        assert_eq!(client.quote(), 100);
        assert_eq!(
            env.events().all(),
            vec![
                &env,
                (
                    id.clone(),
                    (symbol_short!("quote"),).into_val(&env),
                    100u32.into_val(&env)
                )
            ]
        );

        client.set_price(&80);
        assert_eq!(client.get_price(), 80);
        assert_eq!(client.quote(), 80);
        assert_eq!(
            env.events().all(),
            vec![
                &env,
                (
                    id,
                    (symbol_short!("quote"),).into_val(&env),
                    80u32.into_val(&env)
                )
            ]
        );
    }

    #[test]
    #[should_panic(expected = "price not initialized")]
    fn get_price_before_init_panics() {
        let env = test_env();
        let id = env.register(PriceFeed, ());
        PriceFeedClient::new(&env, &id).get_price();
    }

    #[test]
    #[should_panic(expected = "price not initialized")]
    fn quote_before_init_panics() {
        let env = test_env();
        let id = env.register(PriceFeed, ());
        PriceFeedClient::new(&env, &id).quote();
    }
}
