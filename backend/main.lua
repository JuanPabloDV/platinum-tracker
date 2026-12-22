local millennium = require("millennium")
local http = require("http")
local fs = require("fs")
local utils = require("utils")

local MAX_PAGE = 6000000
local MAX_CACHE = 2000000

local function app_id(value)
    local id = tonumber(value)
    if not id or id < 1 or id >= 2147483648 or id % 1 ~= 0 then error("Invalid Steam app ID") end
    return string.format("%.0f", id)
end

-- Hosts that asked us to slow down, and until when.
local wait_until = {}

local function retry_after(headers)
    for name, value in pairs(headers or {}) do
        if tostring(name):lower() == "retry-after" then return tonumber(value) or 3600 end
    end
end

local function request(url, options)
    options = options or {}
    options.timeout = 15
    options.follow_redirects = false
    options.verify_ssl = true
    options.user_agent = "PlatinumTracker"
    local host = url:match("^https://([^/]+)")
    if (wait_until[host] or 0) > utils.time() then error(host .. " asked to wait") end
    local response, reason = http.request(url, options)
    if not response then error(host .. ": " .. tostring(reason)) end
    if response.status == 429 or response.status == 503 then
        local seconds = retry_after(response.headers)
        if seconds then wait_until[host] = utils.time() + math.min(seconds, 86400) end
    end
    if response.status ~= 200 then error(host .. " returned HTTP " .. tostring(response.status)) end
    if #response.body > MAX_PAGE then error(host .. " returned a response that is too large") end
    return response.body
end

-- Cache files: release.json, missable_<appid>.json, trophies_<appid>.json and platinums_<steamid>.json
local function cache_path(name)
    if type(name) ~= "string" or #name > 40 or (name ~= "release" and not name:match("^%l+_%d+$")) then error("Invalid cache name") end
    local folder = millennium.steam_path() .. "/millennium/cache/platinum-tracker"
    return folder .. "/" .. name .. ".json", folder
end

---@ffi
---@param appid number
---@return string
function getSteamAchievementsPage(appid)
    return request("https://steamcommunity.com/achievements/" .. app_id(appid) .. "?l=english")
end

---@ffi
---@param query string
---@return string
function searchPsnGames(query)
    if type(query) ~= "string" or #query < 2 or #query > 200 then error("Invalid game search") end
    return request("https://psntrophyleaders.com/game/autocomplete", {
        method = "POST",
        data = "search_char=" .. utils.url_encode(query),
        headers = { ["Content-Type"] = "application/x-www-form-urlencoded" },
    })
end

---@ffi
---@param slug string
---@return string
function getPsnGamePage(slug)
    if type(slug) ~= "string" or #slug > 180 or not slug:match("^[a-z0-9][a-z0-9%-]+$") then error("Invalid PSN game") end
    return request("https://psntrophyleaders.com/game/view/" .. slug)
end

---@ffi
---@param appid number
---@return string
function getSteamHuntersAchievements(appid)
    return request("https://steamhunters.com/api/apps/" .. app_id(appid) .. "/achievements")
end

-- millennium.toml is bundled as an asset, so the version is written only there.
-- Read once on load: the .star may be replaced while Steam is running.
local plugin_version

---@ffi
---@return string
function getPluginVersion()
    return plugin_version or error("Plugin version not found")
end

---@ffi
---@return string
function getLatestTag()
    local body = request("https://api.github.com/repos/JuanPabloDV/platinum-tracker/releases/latest")
    return body:match('"tag_name"%s*:%s*"([^"]+)"') or error("GitHub returned no release")
end

---@ffi
---@param name string
---@return string
function readCache(name)
    local content = utils.read_file((cache_path(name)))
    if not content or #content > MAX_CACHE then return "" end
    return content
end

---@ffi
---@param name string
---@param content string
---@return boolean
function writeCache(name, content)
    if type(content) ~= "string" or #content > MAX_CACHE then error("Invalid cache content") end
    local path, folder = cache_path(name)
    local created, reason = fs.create_directories(folder)
    if created == nil then error("Could not create the cache folder: " .. tostring(reason)) end
    local written, write_error = utils.write_file(path, content)
    if not written then error("Could not save the cache: " .. tostring(write_error)) end
    return true
end

local defaults = {
    badgeStyle = "trophy",
    minAchievements = 5,
    keepWithDlc = true,
    showDate = true,
    showGrades = true,
    showMissable = true,
    missableNotice = true,
    notifyUpdates = true,
}

return {
    on_load = function()
        plugin_version = (millennium.assets.read("millennium.toml") or ""):match('\nversion%s*=%s*"([%d%.]+)"')
        for key, value in pairs(defaults) do
            if millennium.config.get(key) == nil then millennium.config.set(key, value) end
        end
        millennium.ready()
    end,
    on_unload = function()
    end,
}
