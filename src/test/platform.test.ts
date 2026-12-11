import { test } from 'node:test';
import assert from 'node:assert/strict';
// hap-nodejs comes with the homebridge dev dependency; the tests use its real services.
import * as HAP from '@homebridge/hap-nodejs';
import { MoodeRadioPlatform } from '../platform';
import type { NowPlaying, Station } from '../moode';

const station = (name: string, favorite = true): Station => ({ name, station: `RADIO/${name}.pls`, favorite });

class FakeClient {
  stations_: Station[] = [];
  now: NowPlaying = { state: 'stop' };
  failStations = false;
  played: string[] = [];
  stops = 0;
  async stations(): Promise<Station[]> {
    if (this.failStations) {
      throw new Error('unreachable');
    }
    return this.stations_;
  }
  async play(name: string): Promise<void> {
    this.played.push(name);
  }
  async stop(): Promise<void> {
    this.stops++;
  }
  async nowPlaying(): Promise<NowPlaying> {
    return this.now;
  }
}

function setup(config: Record<string, unknown> = {}) {
  const client = new FakeClient();
  const warnings: string[] = [];
  const log = { info() {}, error() {}, debug() {}, warn: (m: string) => warnings.push(m) };
  const accessory = new HAP.Accessory('moOde Radio', HAP.uuid.generate('test'));
  const api = {
    hap: HAP,
    on() {},
    registerPlatformAccessories() {},
    updatePlatformAccessories() {},
    unregisterPlatformAccessories() {},
  };
  const platform = new MoodeRadioPlatform(log as never, { host: 'moode.local', ...config } as never, api as never);
  const internals = platform as unknown as {
    accessory: HAP.Accessory;
    client: FakeClient;
    reconcile(): Promise<void>;
    handleSet(name: string, on: boolean): Promise<void>;
    sync(): Promise<void>;
  };
  internals.accessory = accessory;
  internals.client = client;

  const sw = (subtype: string) => accessory.getServiceById(HAP.Service.Switch, subtype);
  return {
    client,
    warnings,
    accessory,
    internals,
    station: (name: string) => sw(`station:${name}`),
    stop: () => sw('stop-all'),
    isOn: (subtype: string) => sw(subtype)?.getCharacteristic(HAP.Characteristic.On).value,
    stationSwitches: () => accessory.services.filter((s) => s.subtype?.startsWith('station:')),
  };
}

test('one switch per favourite, extra stations added, others left out, names cleaned for HomeKit', async () => {
  const t = setup({ stations: [{ name: 'Jazz Extra', label: 'Jazz' }] });
  t.client.stations_ = [station('FluxFM - 80s'), station('Not a favourite', false), station('Jazz Extra', false)];
  await t.internals.reconcile();

  assert.ok(t.station('FluxFM - 80s'));
  assert.equal(t.station('Not a favourite'), undefined);
  assert.equal(t.station('Jazz Extra')?.getCharacteristic(HAP.Characteristic.Name).value, 'Jazz');
  assert.equal(t.station('FluxFM - 80s')?.getCharacteristic(HAP.Characteristic.Name).value, 'FluxFM 80s');
  assert.equal(t.stationSwitches().length, 2);
});

test('includeFavorites false keeps only the stations from the config', async () => {
  const t = setup({ includeFavorites: false, stations: [{ name: 'Only This' }] });
  t.client.stations_ = [station('Fav'), station('Only This', false)];
  await t.internals.reconcile();
  assert.deepEqual(t.stationSwitches().map((s) => s.subtype), ['station:Only This']);
});

test('switches of stations that are no longer favourites are removed', async () => {
  const t = setup();
  t.client.stations_ = [station('A'), station('B')];
  await t.internals.reconcile();
  t.client.stations_ = [station('A')];
  await t.internals.reconcile();
  assert.deepEqual(t.stationSwitches().map((s) => s.subtype), ['station:A']);
});

test('a missing station in the config is reported but still gets a switch', async () => {
  const t = setup({ stations: [{ name: 'Typo' }] });
  t.client.stations_ = [station('A')];
  await t.internals.reconcile();
  assert.ok(t.warnings.some((w) => w.includes('Typo')));
  assert.ok(t.station('Typo'));
});

test('more stations than HomeKit allows are cut off with a warning', async () => {
  const t = setup();
  t.client.stations_ = Array.from({ length: 95 }, (_, i) => station(`Station ${i}`));
  await t.internals.reconcile();
  assert.equal(t.stationSwitches().length, 90);
  assert.ok(t.warnings.some((w) => w.includes('95')));
});

test('when moOde cannot be reached the existing switches are kept', async () => {
  const t = setup();
  t.client.stations_ = [station('A'), station('B')];
  await t.internals.reconcile();
  t.client.failStations = true;
  await t.internals.reconcile();
  assert.equal(t.stationSwitches().length, 2);
  assert.ok(t.stop());
  assert.ok(t.warnings.length > 0);
});

test('the stop button is on by default and can be turned off', async () => {
  const on = setup();
  on.client.stations_ = [station('A')];
  await on.internals.reconcile();
  assert.ok(on.stop());

  const off = setup({ stopButton: false });
  off.client.stations_ = [station('A')];
  await off.internals.reconcile();
  assert.equal(off.stop(), undefined);
});

test('turning a station on plays it, turns the others off and the stop button off', async () => {
  const t = setup();
  t.client.stations_ = [station('A'), station('B')];
  await t.internals.reconcile();
  await t.internals.handleSet('A', true);
  await t.internals.handleSet('B', true);
  assert.deepEqual(t.client.played, ['A', 'B']);
  assert.equal(t.isOn('station:A'), false);
  assert.equal(t.isOn('station:B'), true);
  assert.equal(t.isOn('stop-all'), false);
});

test('turning the playing station off stops the music', async () => {
  const t = setup();
  t.client.stations_ = [station('A'), station('B')];
  await t.internals.reconcile();
  t.client.now = { state: 'play', file: 'RADIO/A.pls' };
  await t.internals.handleSet('A', false);
  assert.equal(t.client.stops, 1);
});

test('turning a station off does not stop a different station that is playing', async () => {
  const t = setup();
  t.client.stations_ = [station('A'), station('B')];
  await t.internals.reconcile();
  t.client.now = { state: 'play', file: 'RADIO/B.pls' };
  await t.internals.handleSet('A', false);
  assert.equal(t.client.stops, 0);
});

test('a failing moOde request is reported to HomeKit as a communication failure', async () => {
  const t = setup();
  t.client.stations_ = [station('A')];
  await t.internals.reconcile();
  t.client.play = async () => {
    throw new Error('boom');
  };
  await assert.rejects(t.internals.handleSet('A', true), (err: unknown) => {
    return err instanceof HAP.HapStatusError && err.hapStatus === HAP.HAPStatus.SERVICE_COMMUNICATION_FAILURE;
  });
});

test('sync follows what moOde is playing', async () => {
  const t = setup();
  t.client.stations_ = [station('A'), station('B')];
  await t.internals.reconcile();

  t.client.now = { state: 'play', file: 'RADIO/B.pls' };
  await t.internals.sync();
  assert.equal(t.isOn('station:B'), true);
  assert.equal(t.isOn('station:A'), false);
  assert.equal(t.isOn('stop-all'), false);

  t.client.now = { state: 'pause' };
  await t.internals.sync();
  assert.equal(t.isOn('station:B'), false);
  assert.equal(t.isOn('stop-all'), true);

  // Something that is not one of the stations: the radio is not stopped, no station is on.
  t.client.now = { state: 'play', file: 'somewhere/else.flac' };
  await t.internals.sync();
  assert.equal(t.isOn('station:A'), false);
  assert.equal(t.isOn('stop-all'), false);
});
