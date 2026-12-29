-- Test helper: /bc_eyes shows the next model in front of you, /bc_eyes off removes it.
-- Walk away from it to see the detail levels change. You should not be able to tell when they do.
local models, shown, at = { 'bc_eyes_baby_blue_eye', 'bc_eyes_brown_eye', 'bc_eyes_crimson_gaze_baby_blue', 'bc_eyes_crimson_gaze_brown', 'bc_eyes_crimson_gaze_dark_brown', 'bc_eyes_crimson_gaze_green', 'bc_eyes_crimson_gaze_hazel', 'bc_eyes_dark_brown_eye', 'bc_eyes_green_eye', 'bc_eyes_hazel_eye' }, nil, 0

local function clear()
    if shown and DoesEntityExist(shown) then DeleteEntity(shown) end
    shown = nil
end

RegisterCommand('bc_eyes', function(_, args)
    clear()
    if args[1] == 'off' then return end
    at = at % #models + 1
    local hash = GetHashKey(models[at])
    if not IsModelInCdimage(hash) then print(models[at] .. ' is not in the game: check the stream folder') return end
    RequestModel(hash)
    local stop = GetGameTimer() + 5000
    while not HasModelLoaded(hash) and GetGameTimer() < stop do Wait(10) end
    if not HasModelLoaded(hash) then print(models[at] .. ' did not load') return end
    local ped = PlayerPedId()
    local p = GetOffsetFromEntityInWorldCoords(ped, 0.0, 0.8, 0.6)
    shown = CreateObjectNoOffset(hash, p.x, p.y, p.z, false, false, false)
    SetEntityHeading(shown, GetEntityHeading(ped) + 180.0)
    FreezeEntityPosition(shown, true)
    SetEntityCollision(shown, false, false)
    SetModelAsNoLongerNeeded(hash)
    print(('%s (%d of %d)'):format(models[at], at, #models))
end, false)

AddEventHandler('onResourceStop', function(name) if name == GetCurrentResourceName() then clear() end end)
